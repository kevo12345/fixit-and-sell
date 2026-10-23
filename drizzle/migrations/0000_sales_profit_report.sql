CREATE OR REPLACE FUNCTION public.sales_profit_report(_from timestamptz, _to timestamptz)
RETURNS TABLE(product_id uuid, product_name text, qty numeric, revenue numeric, cost numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT si.product_id, MAX(si.product_name),
    SUM(si.quantity), SUM(si.subtotal),
    SUM(si.quantity * COALESCE(
      (SELECT sm.unit_cost FROM public.stock_movements sm
        WHERE sm.reference_id = s.id AND sm.product_id = si.product_id AND sm.reason = 'sale' AND sm.unit_cost IS NOT NULL
        LIMIT 1),
      p.cost, 0))
  FROM public.sales s
  JOIN public.sale_items si ON si.sale_id = s.id
  LEFT JOIN public.products p ON p.id = si.product_id
  WHERE s.shop_id = public.current_shop_id()
    AND s.status = 'completed'
    AND s.created_at >= _from AND s.created_at < _to
  GROUP BY si.product_id
  ORDER BY SUM(si.subtotal) DESC;
$$;
REVOKE EXECUTE ON FUNCTION public.sales_profit_report(timestamptz, timestamptz) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.sales_profit_report(timestamptz, timestamptz) TO authenticated;