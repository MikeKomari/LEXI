import {
  Archive,
  ArchiveRestore,
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardPaste,
  ChevronRight,
  CircleHelp,
  FolderOpen,
  Inbox,
  Infinity as InfinityGlyph,
  LayoutDashboard,
  Link2,
  Lock,
  Moon,
  Plus,
  RefreshCw,
  Search,
  SquarePen,
  Sun,
  User,
  X,
  type LucideIcon,
} from "lucide-react";

const GLYPHS = {
  dashboard: LayoutDashboard,
  inbox: Inbox,
  edit: SquarePen,
  archive: Archive,
  restore: ArchiveRestore,
  enrich: ClipboardPaste,
  vocabulary: BookOpen,
  relationships: Link2,
  review: RefreshCw,
  lists: FolderOpen,
  transfer: ArrowDownUp,
  sun: Sun,
  moon: Moon,
  plus: Plus,
  search: Search,
  bell: Bell,
  calendar: CalendarDays,
  check: Check,
  lock: Lock,
  "chevron-right": ChevronRight,
  "chevron-down": ChevronDown,
  "arrow-right": ArrowRight,
  "arrow-up-right": ArrowUpRight,
  logo: InfinityGlyph,
  close: X,
  user: User,
  help: CircleHelp,
} as const satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof GLYPHS;

export type IconSize = 16 | 20 | 24;

type IconProps = {
  name: IconName;
  size?: IconSize;
  weight?: "regular" | "semibold";
  className?: string;
};

export function Icon({ name, size = 20, weight = "regular", className }: IconProps) {
  const Glyph = GLYPHS[name];
  return (
    <Glyph
      size={size}
      strokeWidth={weight === "semibold" ? 2 : 1.5}
      className={className}
      aria-hidden="true"
    />
  );
}
