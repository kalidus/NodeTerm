import React from 'react';
import {
  Activity,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  BadgeCheck,
  Bell,
  Bug,
  Cable,
  Calculator,
  Calendar,
  ChartColumn,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  Clock,
  Cloud,
  Code,
  Columns3,
  Copy,
  Cpu,
  Database,
  Download,
  Earth,
  ExternalLink,
  Eye,
  FileSearch,
  FileText,
  Fingerprint,
  FlaskConical,
  Folder,
  FolderOpen,
  Gauge,
  Globe,
  HardDrive,
  Heart,
  History,
  House,
  Image,
  Inbox,
  Info,
  KeyRound,
  Languages,
  LayoutGrid,
  LayoutTemplate,
  ListTree,
  LoaderCircle,
  Lock,
  LockKeyhole,
  LockOpen,
  Maximize2,
  MemoryStick,
  Microscope,
  Minus,
  Monitor,
  Network,
  Palette,
  PanelBottom,
  PanelLeft,
  PanelLeftClose,
  PanelTop,
  Pencil,
  Plug,
  Plus,
  Power,
  Radar,
  RefreshCw,
  Rocket,
  RotateCcw,
  Route,
  Save,
  ScanLine,
  Search,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Siren,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  SquareTerminal,
  Star,
  Tag,
  Terminal,
  Trash2,
  TriangleAlert,
  Upload,
  User,
  Users,
  Vault,
  Video,
  Wallet,
  X
} from 'lucide-react';

/**
 * Registro de iconos Lucide disponibles por nombre.
 * Se importan de forma explícita para mantener el tree-shaking:
 * añade aquí cualquier icono nuevo que necesites.
 */
export const ICONS = {
  Activity,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  BadgeCheck,
  Bell,
  Bug,
  Cable,
  Calculator,
  Calendar,
  ChartColumn,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  Clock,
  Cloud,
  Code,
  Columns3,
  Copy,
  Cpu,
  Database,
  Download,
  Earth,
  ExternalLink,
  Eye,
  FileSearch,
  FileText,
  Fingerprint,
  FlaskConical,
  Folder,
  FolderOpen,
  Gauge,
  Globe,
  HardDrive,
  Heart,
  History,
  House,
  Image,
  Inbox,
  Info,
  KeyRound,
  Languages,
  LayoutGrid,
  LayoutTemplate,
  ListTree,
  LoaderCircle,
  Lock,
  LockKeyhole,
  LockOpen,
  Maximize2,
  MemoryStick,
  Microscope,
  Minus,
  Monitor,
  Network,
  Palette,
  PanelBottom,
  PanelLeft,
  PanelLeftClose,
  PanelTop,
  Pencil,
  Plug,
  Plus,
  Power,
  Radar,
  RefreshCw,
  Rocket,
  RotateCcw,
  Route,
  Save,
  ScanLine,
  Search,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Siren,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  SquareTerminal,
  Star,
  Tag,
  Terminal,
  Trash2,
  TriangleAlert,
  Upload,
  User,
  Users,
  Vault,
  Video,
  Wallet,
  X
};

/**
 * Icono unificado de NodeTerm.
 *
 * - `name` como string de Lucide ("Radar") → icono SVG Lucide.
 * - `name` como clase PrimeIcons ("pi pi-cog") → fallback a <i>, para
 *   permitir la migración gradual sin romper nada.
 * - `name` como componente React → se renderiza tal cual.
 */
const Icon = ({ name, size, strokeWidth, className = '', style, title, ...rest }) => {
  if (!name) return null;

  const resolvedSize = size ?? 'var(--nt-icon-md)';

  if (typeof name === 'string' && name.startsWith('pi ')) {
    return (
      <i
        className={`nt-icon nt-icon--pi ${name} ${className}`}
        style={{ fontSize: resolvedSize, ...style }}
        aria-hidden={title ? undefined : true}
        title={title}
        {...rest}
      />
    );
  }

  const Component = typeof name === 'string' ? ICONS[name] : name;
  if (!Component) {
    if (process.env.NODE_ENV !== 'production') {
      // eslint-disable-next-line no-console
      console.warn(`[Icon] Icono Lucide no registrado: "${name}". Añádelo en components/ui/Icon.jsx`);
    }
    return null;
  }

  return (
    <Component
      className={`nt-icon ${className}`}
      size={typeof resolvedSize === 'number' ? resolvedSize : undefined}
      strokeWidth={strokeWidth ?? 1.75}
      style={typeof resolvedSize === 'number' ? style : { width: resolvedSize, height: resolvedSize, ...style }}
      aria-hidden={title ? undefined : true}
      {...(title ? { 'aria-label': title, role: 'img' } : {})}
      {...rest}
    />
  );
};

export default Icon;
