"use client";

import { NotificationBell } from "~/components/notifications/notification-bell";
import { WorkspaceDock, WorkspaceMobileTools } from "./workspace-dock";
import { NavigationRefraction } from "~/components/liquid-glass/navigation-refraction";
import { DopilotBrand } from "~/components/brand/dopilot-brand";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Bell,
  Building2,
  CalendarDays,
  ChartNoAxesColumn,
  ChevronDown,
  Clock3,
  FileText,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Users,
  WalletCards,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "~/components/ui/alert-dialog";
import { Input } from "~/components/ui/input";
import { AppearanceSwitcher } from "~/components/shared/appearance-switcher";
import { GlassSurface } from "~/components/liquid-glass/glass-surface";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";

type ShellRole = "DOCTOR" | "PATIENT";

type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
};

const doctorNav: NavItem[] = [
  { label: "Resumen", href: "/dashboard", icon: LayoutDashboard },
  { label: "Agenda", href: "/dashboard/appointments", icon: CalendarDays },
  { label: "Pacientes", href: "/dashboard/patients", icon: Users },
  {
    label: "Seguimiento",
    href: "/dashboard/follow-ups",
    icon: Activity,
  },
  { label: "Caja", href: "/dashboard/caja", icon: Receipt },
  { label: "Reportes", href: "/dashboard/reportes", icon: ChartNoAxesColumn },
  { label: "Consultorio", href: "/dashboard/workspace", icon: Building2 },
  { label: "Servicios", href: "/dashboard/services", icon: WalletCards },
  { label: "Horarios", href: "/dashboard/schedule", icon: Clock3 },
  { label: "Notificaciones", href: "/dashboard/notifications", icon: Bell },
  { label: "Perfil", href: "/dashboard/profile", icon: Settings },
  { label: "Privacidad", href: "/dashboard/privacidad", icon: ShieldCheck },
];

const patientNav: NavItem[] = [
  { label: "Inicio", href: "/patient/dashboard", icon: LayoutDashboard },
  { label: "Mis citas", href: "/patient/appointments", icon: CalendarDays },
  { label: "Mis estudios", href: "/patient/studies", icon: FileText },
  { label: "Buscar doctores", href: "/patient/doctors", icon: Search },
  {
    label: "Lista de espera",
    href: "/patient/lista-de-espera",
    icon: ListOrdered,
  },
  {
    label: "Historial médico",
    href: "/patient/medical-history",
    icon: FileText,
  },
  { label: "Notificaciones", href: "/patient/notifications", icon: Bell },
  { label: "Mi perfil", href: "/patient/profile", icon: Settings },
  { label: "Privacidad", href: "/patient/privacidad", icon: ShieldCheck },
];

function isActive(pathname: string, href: string) {
  return href === "/dashboard" || href === "/patient/dashboard"
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({
  item,
  pathname,
  notificationCount = 0,
  privacyAlertCount = 0,
  collapsed = false,
}: {
  item: NavItem;
  pathname: string;
  notificationCount?: number;
  /** ARCO requests overdue or due within three business days. */
  privacyAlertCount?: number;
  collapsed?: boolean;
}) {
  const active = isActive(pathname, item.href);
  const badge =
    item.icon === Bell
      ? notificationCount
      : item.href === "/dashboard/privacidad"
        ? privacyAlertCount
        : 0;
  const Icon = item.icon;

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined}
      className={`sidebar-link group focus-visible:ring-sidebar-ring relative flex min-h-11 shrink-0 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-[13px] transition-[background-color,color,transform] duration-150 focus-visible:ring-2 focus-visible:outline-none active:scale-[0.97] ${collapsed ? "justify-center px-0" : ""} ${
        active
          ? "text-sidebar-primary-foreground font-semibold"
          : "text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-primary-foreground"
      }`}
    >
      <Icon
        className="h-[18px] w-[18px] shrink-0"
        strokeWidth={active ? 2.1 : 1.8}
      />
      {!collapsed && <span className="truncate">{item.label}</span>}
      {badge > 0 &&
        (collapsed ? (
          <span className="bg-sidebar-foreground absolute top-1.5 right-1.5 size-1.5 rounded-full" />
        ) : (
          <span className="bg-sidebar-foreground text-sidebar ml-auto min-w-5 rounded-full px-1 text-center text-[10px] leading-5 font-semibold">
            {badge > 9 ? "9+" : badge}
          </span>
        ))}
    </Link>
  );
}

function MobileNavLink({
  item,
  pathname,
}: {
  item: NavItem;
  pathname: string;
}) {
  const active = isActive(pathname, item.href);
  const Icon = item.icon;
  const compactLabel: Record<string, string> = {
    "/dashboard": "Inicio",
    "/dashboard/follow-ups": "Seguimiento",
    "/patient/appointments": "Citas",
    "/patient/doctors": "Buscar",
    "/patient/studies": "Estudios",
    "/patient/medical-history": "Historial",
  };

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`focus-visible:ring-ring active:bg-accent flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full text-[11px] font-medium tracking-tight transition-colors focus-visible:ring-2 focus-visible:outline-none ${active ? "glass-bubble text-foreground" : "text-muted-foreground"}`}
    >
      <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.2 : 1.8} />
      <span className="max-w-full truncate">
        {compactLabel[item.href] ?? item.label}
      </span>
    </Link>
  );
}

export type WorkspaceOption = {
  clinicId: string;
  name: string;
  slug: string;
  plan: "PRO" | "AGENTIC" | "ENTERPRISE" | "CUSTOM" | null;
  membershipRole: "OWNER" | "ADMIN" | "DOCTOR" | "RECEPTIONIST";
};

function WorkspaceSwitcher({
  workspaces,
  activeClinicId,
  compact = false,
  switching,
  onSelect,
}: {
  workspaces: WorkspaceOption[];
  activeClinicId: string | null;
  compact?: boolean;
  switching: boolean;
  onSelect: (clinicId: string) => void;
}) {
  const activeWorkspace =
    workspaces.find((workspace) => workspace.clinicId === activeClinicId) ??
    workspaces[0];

  if (!activeWorkspace || workspaces.length < 2) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={switching}
          className={`hover:bg-sidebar-accent focus-visible:ring-sidebar-ring flex min-h-10 w-full items-center gap-2 rounded-xl px-2 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none ${compact ? "justify-center" : ""}`}
          aria-label={`Cambiar consultorio, actual: ${activeWorkspace.name}`}
          title={compact ? activeWorkspace.name : undefined}
        >
          <span className="bg-sidebar-foreground/20 text-sidebar-foreground flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold">
            {activeWorkspace.name.slice(0, 1).toUpperCase()}
          </span>
          {!compact && (
            <>
              <span className="text-sidebar-foreground min-w-0 flex-1 truncate text-[13px] font-medium">
                {activeWorkspace.name}
              </span>
              <span className="border-sidebar-foreground/25 text-sidebar-foreground/85 rounded border px-1.5 py-0.5 text-[10px]">
                {activeWorkspace.plan ?? "Consultorio"}
              </span>
              <ChevronDown className="text-sidebar-foreground/65 h-3.5 w-3.5 shrink-0" />
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Tus consultorios</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {workspaces.map((workspace) => (
          <DropdownMenuItem
            key={workspace.clinicId}
            onSelect={() => onSelect(workspace.clinicId)}
            className="gap-3 py-2"
          >
            <span className="bg-accent flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium">
              {workspace.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
            {workspace.clinicId === activeWorkspace.clinicId && (
              <span className="text-muted-foreground text-xs">Actual</span>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ProductShellView({
  role,
  pathname,
  displayName,
  workspaces: workspaceOptions,
  activeClinicId,
  unreadCount,
  privacyAlertCount = 0,
  workspaceSwitching = false,
  onWorkspaceSelect,
  onSignOut,
  isReceptionist = false,
  doctorSelector,
  children,
}: {
  role: ShellRole;
  pathname: string;
  displayName: string;
  workspaces: WorkspaceOption[];
  activeClinicId: string | null;
  unreadCount: number;
  privacyAlertCount?: number;
  workspaceSwitching?: boolean;
  onWorkspaceSelect: (clinicId: string) => void;
  onSignOut: () => void;
  isReceptionist?: boolean;
  doctorSelector?: React.ReactNode;
  children: React.ReactNode;
}) {
  const items =
    role === "DOCTOR"
      ? isReceptionist
        ? doctorNav.filter(
            (item) =>
              item.href === "/dashboard/appointments" ||
              item.href === "/dashboard/caja" ||
              item.href === "/dashboard/notifications",
          )
        : doctorNav
      : patientNav;
  const initial = displayName.slice(0, 1).toUpperCase();
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [moreNavOpen, setMoreNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchShortcut, setSearchShortcut] = useState("Ctrl K");
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (navigator.userAgent.includes("Mac")) setSearchShortcut("⌘ K");
    setSidebarCollapsed(
      window.localStorage.getItem("dopilot-sidebar-collapsed") === "true",
    );
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((current) => {
      window.localStorage.setItem(
        "dopilot-sidebar-collapsed",
        String(!current),
      );
      return !current;
    });
  };
  const primaryMobileItems = items.slice(0, 4);
  const secondaryMobileItems = items.slice(4);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
      }
      if (event.key === "Escape") setCommandOpen(false);
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  const normalizedQuery = commandQuery.trim().toLowerCase();
  const commandItems = normalizedQuery
    ? items.filter((item) => item.label.toLowerCase().includes(normalizedQuery))
    : items;

  const workspaceRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    workspaceRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname]);
  const openCommandMenu = () => {
    setCommandQuery("");
    setCommandOpen(true);
  };

  return (
    <div className="product-layout text-foreground min-h-[100dvh] md:flex">
      <NavigationRefraction />
      <div className="fixed top-5 right-6 z-40 hidden md:block">
        <AppearanceSwitcher />
      </div>
      <AlertDialog open={signOutOpen} onOpenChange={setSignOutOpen}>
        <AlertDialogContent className="sm:max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Deseas salir de la aplicación?</AlertDialogTitle>
            <AlertDialogDescription>
              Se cerrará tu sesión en este dispositivo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => onSignOut()}>
              Sí, cerrar sesión
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <a
        href="#main-content"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-md px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:top-4 focus:left-4"
      >
        Saltar al contenido
      </a>

      <motion.aside
        initial={false}
        animate={{ width: sidebarCollapsed ? 76 : 244 }}
        transition={
          reduceMotion
            ? { duration: 0 }
            : { type: "spring", stiffness: 420, damping: 42 }
        }
        className="product-sidebar border-sidebar-border text-sidebar-foreground/85 sticky top-3 m-3 mr-0 hidden h-[calc(100dvh-1.5rem)] shrink-0 overflow-hidden rounded-[28px] border md:flex md:flex-col"
        aria-label="Barra lateral"
      >
        <div
          className={`border-sidebar-border flex border-b p-2 ${sidebarCollapsed ? "flex-col items-center gap-1" : "items-center justify-between gap-2"}`}
        >
          <Link
            href={role === "DOCTOR" ? "/dashboard" : "/patient/dashboard"}
            className={`text-sidebar-primary-foreground focus-visible:ring-sidebar-ring flex min-h-11 items-center gap-2 rounded-xl px-2 focus-visible:ring-2 focus-visible:outline-none ${sidebarCollapsed ? "justify-center" : ""}`}
            aria-label="Docallia, inicio"
            title={sidebarCollapsed ? "Docallia, inicio" : undefined}
          >
            <DopilotBrand
              markOnly={sidebarCollapsed}
              className="text-sidebar-foreground"
            />
          </Link>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={
              sidebarCollapsed
                ? "Expandir barra lateral"
                : "Colapsar barra lateral"
            }
            aria-expanded={!sidebarCollapsed}
            title={
              sidebarCollapsed
                ? "Expandir barra lateral"
                : "Colapsar barra lateral"
            }
            className="text-sidebar-foreground/65 hover:bg-sidebar-accent focus-visible:ring-sidebar-ring hover:text-sidebar-foreground flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:ring-2 focus-visible:outline-none"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="size-[18px]" />
            ) : (
              <PanelLeftClose className="size-[18px]" />
            )}
          </button>
        </div>
        <div className="border-sidebar-border border-b p-2">
          {role === "DOCTOR" && workspaceOptions.length > 1 ? (
            <WorkspaceSwitcher
              workspaces={workspaceOptions}
              activeClinicId={activeClinicId}
              compact={sidebarCollapsed}
              switching={workspaceSwitching}
              onSelect={onWorkspaceSelect}
            />
          ) : (
            <Link
              href={
                isReceptionist
                  ? "/dashboard/appointments"
                  : role === "DOCTOR"
                    ? "/dashboard/workspace"
                    : "/patient/profile"
              }
              className={`hover:bg-sidebar-accent focus-visible:ring-sidebar-ring flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl px-2 text-left transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none ${sidebarCollapsed ? "justify-center" : ""}`}
              aria-label={
                role === "DOCTOR" ? "Abrir consultorio" : "Abrir mi perfil"
              }
              title={sidebarCollapsed ? displayName : undefined}
            >
              <span className="bg-sidebar-foreground/20 text-sidebar-foreground flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold">
                {initial}
              </span>
              {!sidebarCollapsed && (
                <>
                  <span className="text-sidebar-foreground min-w-0 flex-1 truncate text-[13px] font-medium">
                    {displayName}
                  </span>
                </>
              )}
            </Link>
          )}
        </div>

        {doctorSelector && !sidebarCollapsed && (
          <div className="px-3 pt-2">{doctorSelector}</div>
        )}
        <div className="px-2 pt-2">
          <button
            type="button"
            onClick={openCommandMenu}
            className={`border-sidebar-foreground/10 bg-sidebar-accent/35 text-sidebar-foreground/85 hover:border-sidebar-foreground/60 focus-visible:ring-sidebar-ring hover:text-sidebar-foreground flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-full border px-2.5 text-left text-[13px] transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none ${sidebarCollapsed ? "justify-center px-0" : ""}`}
            aria-label="Buscar sección"
            title={sidebarCollapsed ? "Buscar sección" : undefined}
          >
            <Search className="h-4 w-4" />
            {!sidebarCollapsed && (
              <>
                <span className="flex-1">Buscar sección</span>
                <kbd className="border-sidebar-foreground/25 text-sidebar-foreground/85 rounded border px-1 text-[10px]">
                  {searchShortcut}
                </kbd>
              </>
            )}
          </button>
        </div>

        <nav
          className="sidebar-navigation min-h-0 flex-1 space-y-1 overflow-y-auto px-2 py-3"
          aria-label="Navegación principal"
        >
          {items.slice(0, 4).map((item) => (
            <NavLink
              key={item.href}
              item={item}
              pathname={pathname}
              notificationCount={unreadCount}
              privacyAlertCount={privacyAlertCount}
              collapsed={sidebarCollapsed}
            />
          ))}
          <div className="border-sidebar-border my-3 border-t" />
          {items.slice(4).map((item) => (
            <NavLink
              key={item.href}
              item={item}
              pathname={pathname}
              notificationCount={unreadCount}
              privacyAlertCount={privacyAlertCount}
              collapsed={sidebarCollapsed}
            />
          ))}
        </nav>

        <div className="border-sidebar-border border-t p-2">
          <div
            className={`flex items-center gap-2 ${sidebarCollapsed ? "flex-col" : "justify-between px-2"}`}
          >
            <button
              type="button"
              onClick={() => setSignOutOpen(true)}
              className="text-sidebar-foreground/65 hover:bg-sidebar-accent focus-visible:ring-sidebar-ring hover:text-sidebar-foreground flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:ring-2 focus-visible:outline-none"
              aria-label="Cerrar sesión"
              title="Cerrar sesión"
            >
              <LogOut className="size-[18px]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </motion.aside>

      <div className="product-workspace min-w-0 flex-1">
        <Dialog open={commandOpen} onOpenChange={setCommandOpen}>
          <DialogContent className="border-border bg-card top-[18%] max-w-xl translate-y-0 gap-0 overflow-hidden rounded-[24px] p-0 shadow-[0_20px_60px_rgba(0,0,0,0.16)] sm:top-[20%]">
            <DialogTitle className="sr-only">Buscar en Docallia</DialogTitle>
            <DialogDescription className="sr-only">
              Busca una sección y navega con el teclado.
            </DialogDescription>
            <div className="border-border flex items-center gap-3 border-b px-4">
              <Search className="text-muted-foreground h-4 w-4 shrink-0" />
              <Input
                autoFocus
                value={commandQuery}
                onChange={(event) => setCommandQuery(event.target.value)}
                aria-label="Buscar una sección"
                placeholder="Buscar una sección..."
                className="h-12 border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0"
              />
              <kbd className="border-border text-muted-foreground hidden rounded border px-1.5 py-0.5 text-[10px] sm:inline-flex">
                ESC
              </kbd>
            </div>
            <nav
              className="max-h-[min(22rem,60vh)] overflow-y-auto p-2"
              aria-label="Resultados de búsqueda"
            >
              {commandItems.length > 0 ? (
                commandItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setCommandOpen(false)}
                      className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:text-foreground flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors focus-visible:outline-none"
                    >
                      <Icon className="text-muted-foreground h-4 w-4" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })
              ) : (
                <p className="text-muted-foreground px-3 py-8 text-center text-sm">
                  No encontramos una sección con ese nombre.
                </p>
              )}
            </nav>
          </DialogContent>
        </Dialog>
        <div className="mobile-shell-header border-border/50 bg-card sticky top-0 z-30 border-b md:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <Link
              href={role === "DOCTOR" ? "/dashboard" : "/patient/dashboard"}
              className="flex items-center gap-2 font-semibold tracking-tight"
            >
              <DopilotBrand markOnly />
            </Link>
            <div className="flex items-center gap-1">
              <AppearanceSwitcher />
              {role === "DOCTOR" && workspaceOptions.length > 1 && (
                <div className="mr-1 w-10">
                  <WorkspaceSwitcher
                    workspaces={workspaceOptions}
                    activeClinicId={activeClinicId}
                    compact
                    switching={workspaceSwitching}
                    onSelect={onWorkspaceSelect}
                  />
                </div>
              )}
              <NotificationBell role={role} unreadCount={unreadCount} />
              <button
                type="button"
                onClick={openCommandMenu}
                className="text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md p-2 transition-colors focus-visible:ring-2 focus-visible:outline-none"
                aria-label="Buscar sección"
              >
                <Search className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSignOutOpen(true)}
                className="text-muted-foreground focus-visible:ring-ring flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md p-2 focus-visible:ring-2 focus-visible:outline-none"
                aria-label="Cerrar sesión"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
        <Dialog open={moreNavOpen} onOpenChange={setMoreNavOpen}>
          <DialogContent className="top-auto bottom-0 left-0 max-h-[min(75dvh,38rem)] w-full max-w-none translate-x-0 translate-y-0 gap-4 rounded-t-2xl rounded-b-none px-4 pt-7 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] sm:bottom-1/2 sm:left-1/2 sm:w-[calc(100%-2rem)] sm:max-w-md sm:-translate-x-1/2 sm:translate-y-1/2 sm:rounded-xl sm:p-6">
            <DialogTitle className="text-base">Más secciones</DialogTitle>
            <DialogDescription>
              Accesos secundarios de tu cuenta.
            </DialogDescription>
            <nav className="grid gap-1" aria-label="Más secciones">
              {secondaryMobileItems.map((item) => {
                const Icon = item.icon;
                const active = isActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreNavOpen(false)}
                    className={`focus-visible:ring-ring flex min-h-12 items-center gap-3 rounded-md px-3 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none ${active ? "bg-accent text-foreground font-medium" : "text-muted-foreground hover:bg-accent"}`}
                  >
                    <Icon className="text-muted-foreground h-4 w-4" />
                    <span className="flex-1">{item.label}</span>
                    {item.icon === Bell && unreadCount > 0 && (
                      <span className="bg-primary text-primary-foreground rounded-full px-2 py-0.5 text-xs">
                        {unreadCount > 9 ? "9+" : unreadCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
            <WorkspaceMobileTools role={role} isReceptionist={isReceptionist} />
          </DialogContent>
        </Dialog>
        <nav
          className="mobile-tab-bar fixed right-3 bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-3 z-40 md:hidden"
          aria-label="Navegación móvil"
        >
          <GlassSurface
            backdrop="content"
            className="mobile-nav-surface"
            contentClassName="flex p-1.5"
          >
            {primaryMobileItems.map((item) => (
              <MobileNavLink key={item.href} item={item} pathname={pathname} />
            ))}
            <button
              type="button"
              onClick={() => setMoreNavOpen(true)}
              className={`focus-visible:ring-ring active:bg-accent flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full text-[11px] font-medium tracking-tight transition-colors focus-visible:ring-2 focus-visible:outline-none ${moreNavOpen || secondaryMobileItems.some((item) => isActive(pathname, item.href)) ? "glass-bubble text-foreground" : "text-muted-foreground"}`}
              aria-haspopup="dialog"
              aria-expanded={moreNavOpen}
            >
              <MoreHorizontal className="h-[18px] w-[18px]" />
              <span>Más</span>
            </button>
          </GlassSurface>
        </nav>
        <div ref={workspaceRef} className="product-view-scroll">
          <main
            id="main-content"
            className="min-w-0 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-0"
          >
            {children}
          </main>
        </div>
        <WorkspaceDock
          role={role}
          unreadCount={unreadCount}
          isReceptionist={isReceptionist}
        />
      </div>
    </div>
  );
}
