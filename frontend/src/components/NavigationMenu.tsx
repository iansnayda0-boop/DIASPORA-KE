import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import {
  BadgeCheck,
  Bell,
  BookOpen,
  CalendarDays,
  CircleDot,
  CircleHelp,
  FileText,
  Flag,
  Globe2,
  LockKeyhole,
  LogOut,
  Menu,
  MessageSquareText,
  Settings,
  Shield,
  ShieldCheck,
  UserPlus,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  Link,
  NavLink,
  useLocation,
  useNavigate,
  type NavLinkRenderProps,
} from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ProfileAvatar from '../features/profiles/components/ProfileAvatar';
import { useNavigationBadges } from '../features/notifications/hooks/useNavigationBadges';
import '../styles/navigation-menu.css';

interface NavigationLinkProps {
  to: string;
  label: string;
  icon: LucideIcon;
  onNavigate: () => void;
  end?: boolean;
  count?: number;
  countLabel?: string;
}

function NavigationLink({ to, label, icon: Icon, onNavigate, end, count, countLabel }: NavigationLinkProps) {
  const hasCount = count !== undefined && count > 0;
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }: NavLinkRenderProps) =>
        `navigation-drawer-link${isActive ? ' is-active' : ''}`
      }
      onClick={onNavigate}
      aria-label={hasCount ? `${label}, ${count} ${countLabel ?? 'unread'}` : undefined}
    >
      <span className="navigation-drawer-icon">
        <Icon size={18} aria-hidden="true" />
        {hasCount ? (
          <span className="navigation-drawer-badge" aria-hidden="true">
            {count > 99 ? '99+' : count}
          </span>
        ) : null}
      </span>
      <span>{label}</span>
    </NavLink>
  );
}

function NavigationSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="navigation-drawer-section" aria-label={title}>
      <h2>{title}</h2>
      <div className="navigation-drawer-links">{children}</div>
    </section>
  );
}

export default function NavigationMenu() {
  const { emailVerified, me, profile, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const { counts: badgeCounts } = useNavigationBadges();
  const location = useLocation();
  const navigate = useNavigate();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const drawerId = 'authenticated-navigation-drawer';
  const displayName = profile?.fullName ?? me?.profile.fullName ?? 'Member';
  const permissions = me?.user.permissions ?? [];
  const can = (permission: string) => permissions.includes(permission);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    closeRef.current?.focus();
    document.body.style.overflow = 'hidden';

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        (drawerRef.current?.contains(target) || triggerRef.current?.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open]);

  const closeMenu = () => setOpen(false);

  const trapFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;

    const focusable = event.currentTarget.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    );
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }

    const first = focusable.item(0);
    const last = focusable.item(focusable.length - 1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    closeMenu();
    try {
      await signOut();
      navigate('/login', { replace: true });
    } catch (caught) {
      navigate('/login', {
        replace: true,
        state: {
          signOutError:
            caught instanceof Error ? caught.message : 'Could not sign out. Please try again.',
        },
      });
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="navigation-menu-trigger"
        aria-label="Toggle navigation menu"
        aria-controls={open ? drawerId : undefined}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((current) => !current)}
      >
        <Menu size={21} aria-hidden="true" />
      </button>

      {open ? (
        <div className="navigation-drawer-backdrop">
          <aside
            ref={drawerRef}
            id={drawerId}
            className="navigation-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Diaspora KE navigation"
            onKeyDown={trapFocus}
          >
            <div className="navigation-drawer-header">
              <Link to="/dashboard" className="navigation-drawer-brand" onClick={closeMenu}>
                <span className="brand-mark" aria-hidden="true">
                  <Globe2 size={18} strokeWidth={2.2} />
                </span>
                <span>Diaspora KE</span>
              </Link>
              <button
                ref={closeRef}
                type="button"
                className="navigation-drawer-close"
                aria-label="Close navigation menu"
                onClick={closeMenu}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <div className="navigation-drawer-scroll">
              <div className="navigation-user">
                <ProfileAvatar url={profile?.avatarUrl ?? null} name={displayName} size="md" />
                <span className="navigation-user-info">
                  <strong>{displayName}</strong>
                  {profile?.username ? <span>@{profile.username}</span> : null}
                  {emailVerified ? (
                    <span className="navigation-user-verified">
                      <BadgeCheck size={14} aria-hidden="true" />
                      Email verified
                    </span>
                  ) : null}
                </span>
              </div>

              <nav aria-label="Member navigation">
                <NavigationSection title="Personal space">
                  <NavigationLink
                    to="/profile"
                    label="My profile"
                    icon={UserRound}
                    onNavigate={closeMenu}
                    end
                  />
                  {emailVerified ? (
                    <NavigationLink
                      to="/profile/edit"
                      label="Edit profile"
                      icon={Settings}
                      onNavigate={closeMenu}
                    />
                  ) : null}
                </NavigationSection>

                <NavigationSection title="Communities">
                  <NavigationLink
                    to="/discover"
                    label="Discover People"
                    icon={UserRound}
                    onNavigate={closeMenu}
                  />
                  <NavigationLink
                    to="/connections"
                    label="My connections"
                    icon={UserPlus}
                    onNavigate={closeMenu}
                    count={badgeCounts['/connections']}
                    countLabel="unread connection updates"
                  />
                  <NavigationLink
                    to="/communities"
                    label="Discover communities"
                    icon={UsersRound}
                    onNavigate={closeMenu}
                    end
                  />
                  <NavigationLink
                    to="/communities/me"
                    label="My communities"
                    icon={UsersRound}
                    onNavigate={closeMenu}
                    count={badgeCounts['/communities/me']}
                    countLabel="unread community updates"
                  />
                  {emailVerified ? (
                    <NavigationLink
                      to="/communities/new"
                      label="Create community"
                      icon={Globe2}
                      onNavigate={closeMenu}
                    />
                  ) : null}
                </NavigationSection>

                <NavigationSection title="Events">
                  <NavigationLink
                    to="/events"
                    label="Events"
                    icon={CalendarDays}
                    onNavigate={closeMenu}
                    end
                    count={badgeCounts['/events']}
                    countLabel="unread event updates"
                  />
                  <NavigationLink
                    to="/events/me"
                    label="My events"
                    icon={CalendarDays}
                    onNavigate={closeMenu}
                    count={badgeCounts['/events/me']}
                    countLabel="unread event updates"
                  />
                  <NavigationLink
                    to="/events/calendar"
                    label="Event calendar"
                    icon={CalendarDays}
                    onNavigate={closeMenu}
                  />
                  {emailVerified ? (
                    <NavigationLink
                      to="/events/new"
                      label="Create event"
                      icon={CalendarDays}
                      onNavigate={closeMenu}
                    />
                  ) : null}
                </NavigationSection>

                <NavigationSection title="Communication">
                  <NavigationLink
                    to="/messages"
                    label="Messages"
                    icon={MessageSquareText}
                    onNavigate={closeMenu}
                    end
                    count={badgeCounts['/messages']}
                    countLabel="unread messages"
                  />
                  <NavigationLink
                    to="/status"
                    label="Status"
                    icon={CircleDot}
                    onNavigate={closeMenu}
                    end
                    count={badgeCounts['/status']}
                    countLabel="unread status updates"
                  />
                  <NavigationLink
                    to="/notifications"
                    label="Notifications"
                    icon={Bell}
                    onNavigate={closeMenu}
                    count={badgeCounts['/notifications']}
                    countLabel="unread notifications"
                  />
                </NavigationSection>

                {emailVerified ? (
                  <NavigationSection title="Account & preferences">
                    <NavigationLink
                      to="/settings"
                      label="Privacy & account"
                      icon={LockKeyhole}
                      onNavigate={closeMenu}
                    />
                    <NavigationLink
                      to="/settings/notifications"
                      label="Notification settings"
                      icon={Settings}
                      onNavigate={closeMenu}
                    />
                    <NavigationLink
                      to="/settings/messaging"
                      label="Messaging privacy"
                      icon={LockKeyhole}
                      onNavigate={closeMenu}
                    />
                  </NavigationSection>
                ) : null}

                <NavigationSection title="Help & support">
                  <NavigationLink
                    to="/reports"
                    label="My reports"
                    icon={Flag}
                    onNavigate={closeMenu}
                    count={badgeCounts['/reports']}
                    countLabel="unread report updates"
                  />
                  <NavigationLink
                    to="/blocked"
                    label="Blocked members"
                    icon={LockKeyhole}
                    onNavigate={closeMenu}
                  />
                  <NavigationLink
                    to="/#trust-and-safety"
                    label="Trust & safety"
                    icon={CircleHelp}
                    onNavigate={closeMenu}
                  />
                  <NavigationLink
                    to="/#how-it-works"
                    label="How it works"
                    icon={BookOpen}
                    onNavigate={closeMenu}
                  />
                  <NavigationLink
                    to="/terms"
                    label="Terms of service"
                    icon={FileText}
                    onNavigate={closeMenu}
                  />
                  <NavigationLink
                    to="/privacy"
                    label="Privacy policy"
                    icon={ShieldCheck}
                    onNavigate={closeMenu}
                  />
                </NavigationSection>

                {can('reports.view') ? (
                  <NavigationSection title="Moderation">
                    <NavigationLink
                      to="/moderation"
                      label="Moderation dashboard"
                      icon={Shield}
                      onNavigate={closeMenu}
                      end
                    />
                    <NavigationLink
                      to="/moderation/reports"
                      label="Reports queue"
                      icon={Flag}
                      onNavigate={closeMenu}
                    />
                    <NavigationLink
                      to="/moderation/history"
                      label="Moderation history"
                      icon={FileText}
                      onNavigate={closeMenu}
                    />
                  </NavigationSection>
                ) : null}

                {permissions.some((permission) =>
                  [
                    'users.view',
                    'users.verify',
                    'roles.view',
                    'users.suspend',
                    'audit.view',
                  ].includes(permission),
                ) ? (
                  <NavigationSection title="Administration">
                    {can('users.view') ? (
                      <>
                        <NavigationLink
                          to="/admin"
                          label="Admin dashboard"
                          icon={Shield}
                          onNavigate={closeMenu}
                          end
                        />
                        <NavigationLink
                          to="/admin/users"
                          label="User management"
                          icon={UsersRound}
                          onNavigate={closeMenu}
                        />
                      </>
                    ) : null}
                    {can('users.verify') ? (
                      <NavigationLink
                        to="/admin/verifications"
                        label="Verification management"
                        icon={BadgeCheck}
                        onNavigate={closeMenu}
                      />
                    ) : null}
                    {can('roles.view') ? (
                      <>
                        <NavigationLink
                          to="/admin/roles"
                          label="Role management"
                          icon={ShieldCheck}
                          onNavigate={closeMenu}
                        />
                        <NavigationLink
                          to="/admin/permissions"
                          label="Permission management"
                          icon={LockKeyhole}
                          onNavigate={closeMenu}
                        />
                      </>
                    ) : null}
                    {can('events.manage') ? (
                      <NavigationLink
                        to="/admin/event-categories"
                        label="Event categories"
                        icon={CalendarDays}
                        onNavigate={closeMenu}
                      />
                    ) : null}
                    {can('users.suspend') ? (
                      <NavigationLink
                        to="/admin/restrictions"
                        label="Account restrictions"
                        icon={LockKeyhole}
                        onNavigate={closeMenu}
                      />
                    ) : null}
                    {can('audit.view') ? (
                      <NavigationLink
                        to="/admin/audit"
                        label="Audit logs"
                        icon={FileText}
                        onNavigate={closeMenu}
                      />
                    ) : null}
                  </NavigationSection>
                ) : null}
              </nav>
            </div>

            <div className="navigation-drawer-footer">
              <Link to="/#trust-and-safety" className="navigation-drawer-help" onClick={closeMenu}>
                <CircleHelp size={18} aria-hidden="true" />
                <span>Help & support</span>
              </Link>
              <button
                type="button"
                className="navigation-drawer-signout"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
              >
                <LogOut size={18} aria-hidden="true" />
                <span>{signingOut ? 'Signing out…' : 'Sign out'}</span>
              </button>
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}
