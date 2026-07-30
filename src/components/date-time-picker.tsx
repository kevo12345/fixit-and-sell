import { format, parse, isValid } from "date-fns";
import { CalendarIcon, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type Props = {
  /** value is a `yyyy-MM-dd'T'HH:mm` local string (same as an <input type="datetime-local">) */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** time used when a day is picked and no time was set yet */
  defaultTime?: string;
};

const FMT = "yyyy-MM-dd'T'HH:mm";

function toDate(value: string): Date | undefined {
  if (!value) return undefined;
  const d = parse(value, FMT, new Date());
  return isValid(d) ? d : undefined;
}

export function DateTimePicker({ value, onChange, placeholder = "Pick date & time", defaultTime = "00:00" }: Props) {
  const date = toDate(value);
  const time = value ? value.slice(11, 16) : defaultTime;

  const setDay = (day: Date | undefined) => {
    if (!day) return onChange("");
    onChange(`${format(day, "yyyy-MM-dd")}T${time || defaultTime}`);
  };

  const setTime = (t: string) => {
    const day = date ?? new Date();
    onChange(`${format(day, "yyyy-MM-dd")}T${t || defaultTime}`);
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className={cn("w-full justify-start text-left font-normal", !value && "text-muted-foreground")}
        >
          <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
          <span className="truncate">{date ? format(date, "dd MMM yyyy, HH:mm") : placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar mode="single" selected={date} onSelect={setDay} initialFocus className="p-3 pointer-events-auto" />
        <div className="flex items-center gap-2 border-t p-3">
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-9" />
          <Button variant="ghost" size="sm" onClick={() => onChange("")} disabled={!value}>
            <X className="mr-1 h-3.5 w-3.5" /> Clear
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
