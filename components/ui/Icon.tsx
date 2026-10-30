import {
  Archive,
  ArchiveRestore,
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Cloud,
  CloudAlert,
  CloudCheck,
  CloudOff,
  ChevronRight,
  CircleHelp,
  Download,
  FolderOpen,
  Inbox,
  LayoutDashboard,
  Link2,
  LoaderCircle,
  Lock,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Search,
  SquarePen,
  Sun,
  Upload,
  User,
  Volume2,
  X,
  type LucideIcon,
} from "lucide-react";

// The LEXI logo is not an icon glyph; it lives in components/brand/LexiMark.tsx.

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
  calendar: CalendarDays,
  check: Check,
  lock: Lock,
  "chevron-right": ChevronRight,
  "chevron-down": ChevronDown,
  "chevron-up": ChevronUp,
  "arrow-right": ArrowRight,
  "arrow-up-right": ArrowUpRight,
  close: X,
  user: User,
  help: CircleHelp,
  download: Download,
  upload: Upload,
  volume: Volume2,
  cloud: Cloud,
  "cloud-check": CloudCheck,
  "cloud-alert": CloudAlert,
  "cloud-off": CloudOff,
  "log-out": LogOut,
  loader: LoaderCircle,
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
