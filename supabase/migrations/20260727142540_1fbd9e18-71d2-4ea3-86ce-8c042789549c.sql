
-- Extend role enum
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumlabel = 'accountant' AND enumtypid = 'app_role'::regtype) THEN
    ALTER TYPE app_role ADD VALUE 'accountant';
  END IF;
END $$;

-- Chart of accounts
CREATE TABLE public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('asset','liability','equity','revenue','expense')),
  subtype text,
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounts TO authenticated;
GRANT ALL ON public.accounts TO service_role;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "accounts read shop" ON public.accounts FOR SELECT TO authenticated USING (shop_id = current_shop_id());
CREATE POLICY "accounts manage" ON public.accounts FOR ALL TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager())
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());
CREATE TRIGGER trg_accounts_updated BEFORE UPDATE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Journal entries (header)
CREATE TABLE public.journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL,
  entry_number text NOT NULL DEFAULT ('JE-' || to_char(now(),'YYYYMMDDHH24MISS') || '-' || substr(gen_random_uuid()::text,1,4)),
  entry_date date NOT NULL DEFAULT CURRENT_DATE,
  memo text,
  source_type text,
  source_id uuid,
  is_posted boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.journal_entries TO authenticated;
GRANT ALL ON public.journal_entries TO service_role;
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "je read shop" ON public.journal_entries FOR SELECT TO authenticated USING (shop_id = current_shop_id());
CREATE POLICY "je manage" ON public.journal_entries FOR ALL TO authenticated
  USING (shop_id = current_shop_id() AND is_shop_manager())
  WITH CHECK (shop_id = current_shop_id() AND is_shop_manager());
CREATE TRIGGER trg_je_updated BEFORE UPDATE ON public.journal_entries
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Journal lines
CREATE TABLE public.journal_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_entry_id uuid NOT NULL REFERENCES public.journal_entries(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.accounts(id),
  debit numeric NOT NULL DEFAULT 0,
  credit numeric NOT NULL DEFAULT 0,
  memo text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.journal_lines TO authenticated;
GRANT ALL ON public.journal_lines TO service_role;
ALTER TABLE public.journal_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "jl read shop" ON public.journal_lines FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.journal_entries j WHERE j.id = journal_lines.journal_entry_id AND j.shop_id = current_shop_id())
);
CREATE POLICY "jl manage" ON public.journal_lines FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM public.journal_entries j WHERE j.id = journal_lines.journal_entry_id AND j.shop_id = current_shop_id() AND is_shop_manager())
) WITH CHECK (
  EXISTS (SELECT 1 FROM public.journal_entries j WHERE j.id = journal_lines.journal_entry_id AND j.shop_id = current_shop_id() AND is_shop_manager())
);

CREATE INDEX idx_jl_entry ON public.journal_lines(journal_entry_id);
CREATE INDEX idx_jl_account ON public.journal_lines(account_id);
CREATE INDEX idx_je_shop_date ON public.journal_entries(shop_id, entry_date);

-- Seed helper: default chart for a shop
CREATE OR REPLACE FUNCTION public.seed_default_accounts(_shop uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.accounts (shop_id, code, name, type, subtype, is_system) VALUES
    (_shop,'1000','Cash','asset','cash',true),
    (_shop,'1010','Bank','asset','cash',true),
    (_shop,'1020','Mobile Money','asset','cash',true),
    (_shop,'1100','Accounts Receivable','asset','ar',true),
    (_shop,'1200','Inventory','asset','inventory',true),
    (_shop,'2000','Accounts Payable','liability','ap',true),
    (_shop,'2100','Tax Payable','liability','tax',true),
    (_shop,'3000','Owner Equity','equity','equity',true),
    (_shop,'4000','Sales Revenue','revenue','sales',true),
    (_shop,'4100','Sales Discounts','revenue','contra',true),
    (_shop,'5000','Cost of Goods Sold','expense','cogs',true),
    (_shop,'6000','Operating Expenses','expense','opex',true)
  ON CONFLICT (shop_id, code) DO NOTHING;
END $$;

-- Seed for existing shops
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT id FROM public.shops LOOP
    PERFORM public.seed_default_accounts(r.id);
  END LOOP;
END $$;

-- Extend handle_new_user to seed accounts for new shops
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _shop uuid; _shop_name text; _full text;
BEGIN
  _shop_name := COALESCE(NULLIF(NEW.raw_user_meta_data->>'shop_name',''), 'My Shop');
  _full := COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name',''), split_part(NEW.email,'@',1));
  INSERT INTO public.shops (name, owner_id) VALUES (_shop_name, NEW.id) RETURNING id INTO _shop;
  INSERT INTO public.profiles (id, full_name, shop_id) VALUES (NEW.id, _full, _shop)
    ON CONFLICT (id) DO UPDATE SET shop_id = EXCLUDED.shop_id, full_name = EXCLUDED.full_name;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin') ON CONFLICT DO NOTHING;
  INSERT INTO public.categories (shop_id, name, icon) VALUES
    (_shop,'Hand Tools','wrench'),(_shop,'Power Tools','zap'),
    (_shop,'Plumbing','droplet'),(_shop,'Electrical','plug'),
    (_shop,'Paint & Finish','palette'),(_shop,'Fasteners','nut');
  PERFORM public.seed_default_accounts(_shop);
  RETURN NEW;
END $$;

-- Helper: find account by code
CREATE OR REPLACE FUNCTION public.acct(_shop uuid, _code text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.accounts WHERE shop_id = _shop AND code = _code LIMIT 1;
$$;

-- Auto-post: sale
CREATE OR REPLACE FUNCTION public.post_sale_journal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _je uuid; _debit_acct uuid; _cogs numeric := 0;
BEGIN
  IF NEW.status <> 'completed' OR NEW.total = 0 THEN RETURN NEW; END IF;

  _debit_acct := CASE NEW.payment_method
    WHEN 'cash' THEN acct(NEW.shop_id,'1000')
    WHEN 'card' THEN acct(NEW.shop_id,'1010')
    WHEN 'mpesa' THEN acct(NEW.shop_id,'1020')
    WHEN 'mobile' THEN acct(NEW.shop_id,'1020')
    WHEN 'credit' THEN acct(NEW.shop_id,'1100')
    ELSE acct(NEW.shop_id,'1000')
  END;

  INSERT INTO public.journal_entries (shop_id, entry_date, memo, source_type, source_id, created_by)
  VALUES (NEW.shop_id, NEW.created_at::date, 'Sale ' || NEW.receipt_number, 'sale', NEW.id, NEW.cashier_id)
  RETURNING id INTO _je;

  -- Debit cash/AR total
  INSERT INTO public.journal_lines (journal_entry_id, account_id, debit, credit)
    VALUES (_je, _debit_acct, NEW.total, 0);
  -- Credit revenue subtotal
  INSERT INTO public.journal_lines (journal_entry_id, account_id, debit, credit)
    VALUES (_je, acct(NEW.shop_id,'4000'), 0, NEW.subtotal);
  -- Credit tax
  IF NEW.tax > 0 THEN
    INSERT INTO public.journal_lines (journal_entry_id, account_id, debit, credit)
      VALUES (_je, acct(NEW.shop_id,'2100'), 0, NEW.tax);
  END IF;
  -- Debit discount (contra-revenue)
  IF NEW.discount > 0 THEN
    INSERT INTO public.journal_lines (journal_entry_id, account_id, debit, credit)
      VALUES (_je, acct(NEW.shop_id,'4100'), NEW.discount, 0);
  END IF;

  -- COGS + reduce inventory
  SELECT COALESCE(SUM(si.quantity * COALESCE(p.cost,0)),0) INTO _cogs
    FROM public.sale_items si LEFT JOIN public.products p ON p.id = si.product_id
    WHERE si.sale_id = NEW.id;
  IF _cogs > 0 THEN
    INSERT INTO public.journal_lines (journal_entry_id, account_id, debit, credit)
      VALUES (_je, acct(NEW.shop_id,'5000'), _cogs, 0);
    INSERT INTO public.journal_lines (journal_entry_id, account_id, debit, credit)
      VALUES (_je, acct(NEW.shop_id,'1200'), 0, _cogs);
  END IF;

  RETURN NEW;
END $$;

-- Trigger AFTER INSERT on sales - but sale_items are inserted after; use AFTER UPDATE when total is set
-- checkout_sale updates the sale total after inserting items. Trigger on UPDATE of total.
CREATE TRIGGER trg_post_sale_journal
  AFTER UPDATE OF total ON public.sales
  FOR EACH ROW
  WHEN (NEW.total > 0 AND (OLD.total IS DISTINCT FROM NEW.total) AND OLD.total = 0)
  EXECUTE FUNCTION public.post_sale_journal();

-- Auto-post: PO received
CREATE OR REPLACE FUNCTION public.post_po_journal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _je uuid;
BEGIN
  IF NEW.status <> 'received' OR OLD.status = 'received' THEN RETURN NEW; END IF;
  INSERT INTO public.journal_entries (shop_id, entry_date, memo, source_type, source_id, created_by)
  VALUES (NEW.shop_id, COALESCE(NEW.received_at::date, CURRENT_DATE), 'PO ' || NEW.po_number, 'purchase_order', NEW.id, NEW.created_by)
  RETURNING id INTO _je;
  -- Debit inventory, credit AP
  INSERT INTO public.journal_lines (journal_entry_id, account_id, debit, credit)
    VALUES (_je, acct(NEW.shop_id,'1200'), NEW.total, 0);
  INSERT INTO public.journal_lines (journal_entry_id, account_id, debit, credit)
    VALUES (_je, acct(NEW.shop_id,'2000'), 0, NEW.total);
  RETURN NEW;
END $$;
CREATE TRIGGER trg_post_po_journal AFTER UPDATE ON public.purchase_orders
  FOR EACH ROW EXECUTE FUNCTION public.post_po_journal();

-- Auto-post: expense
CREATE OR REPLACE FUNCTION public.post_expense_journal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _je uuid; _cash uuid;
BEGIN
  _cash := CASE NEW.payment_method
    WHEN 'cash' THEN acct(NEW.shop_id,'1000')
    WHEN 'bank' THEN acct(NEW.shop_id,'1010')
    WHEN 'card' THEN acct(NEW.shop_id,'1010')
    WHEN 'mpesa' THEN acct(NEW.shop_id,'1020')
    WHEN 'mobile' THEN acct(NEW.shop_id,'1020')
    ELSE acct(NEW.shop_id,'1000')
  END;
  INSERT INTO public.journal_entries (shop_id, entry_date, memo, source_type, source_id, created_by)
  VALUES (NEW.shop_id, NEW.paid_on, COALESCE(NEW.description, NEW.category), 'expense', NEW.id, NEW.created_by)
  RETURNING id INTO _je;
  INSERT INTO public.journal_lines (journal_entry_id, account_id, debit, credit)
    VALUES (_je, acct(NEW.shop_id,'6000'), NEW.amount, 0);
  INSERT INTO public.journal_lines (journal_entry_id, account_id, debit, credit)
    VALUES (_je, _cash, 0, NEW.amount);
  RETURN NEW;
END $$;
CREATE TRIGGER trg_post_expense_journal AFTER INSERT ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.post_expense_journal();

-- Auto-post: customer payment
CREATE OR REPLACE FUNCTION public.post_customer_payment_journal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _je uuid; _cash uuid;
BEGIN
  _cash := CASE NEW.method
    WHEN 'cash' THEN acct(NEW.shop_id,'1000')
    WHEN 'bank' THEN acct(NEW.shop_id,'1010')
    WHEN 'mpesa' THEN acct(NEW.shop_id,'1020')
    WHEN 'mobile' THEN acct(NEW.shop_id,'1020')
    ELSE acct(NEW.shop_id,'1000')
  END;
  INSERT INTO public.journal_entries (shop_id, entry_date, memo, source_type, source_id, created_by)
  VALUES (NEW.shop_id, NEW.created_at::date, 'Customer payment', 'customer_payment', NEW.id, NEW.created_by)
  RETURNING id INTO _je;
  INSERT INTO public.journal_lines (journal_entry_id, account_id, debit, credit)
    VALUES (_je, _cash, NEW.amount, 0);
  INSERT INTO public.journal_lines (journal_entry_id, account_id, debit, credit)
    VALUES (_je, acct(NEW.shop_id,'1100'), 0, NEW.amount);
  RETURN NEW;
END $$;
CREATE TRIGGER trg_post_customer_payment_journal AFTER INSERT ON public.customer_payments
  FOR EACH ROW EXECUTE FUNCTION public.post_customer_payment_journal();

-- Report helper: account totals in date range
CREATE OR REPLACE FUNCTION public.account_balances(_from date, _to date)
RETURNS TABLE(account_id uuid, code text, name text, type text, debit numeric, credit numeric, balance numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.id, a.code, a.name, a.type,
    COALESCE(SUM(jl.debit),0) AS debit,
    COALESCE(SUM(jl.credit),0) AS credit,
    CASE WHEN a.type IN ('asset','expense')
      THEN COALESCE(SUM(jl.debit),0) - COALESCE(SUM(jl.credit),0)
      ELSE COALESCE(SUM(jl.credit),0) - COALESCE(SUM(jl.debit),0)
    END AS balance
  FROM public.accounts a
  LEFT JOIN public.journal_lines jl ON jl.account_id = a.id
  LEFT JOIN public.journal_entries je ON je.id = jl.journal_entry_id
    AND je.shop_id = current_shop_id()
    AND (_from IS NULL OR je.entry_date >= _from)
    AND (_to IS NULL OR je.entry_date <= _to)
  WHERE a.shop_id = current_shop_id()
  GROUP BY a.id, a.code, a.name, a.type
  ORDER BY a.code;
$$;
