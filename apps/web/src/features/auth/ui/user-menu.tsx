import { useEffect, useRef, useState, type ReactElement, type RefObject } from 'react'
import { Link, useNavigate } from 'react-router'
import { useT } from '@dorutj/i18n'
import { useAuthStore } from '@/shared/api/auth-store'
import { useLocale } from '@/shared/config/locale-provider'

const MENU_ITEM_CLASS =
  'flex min-h-12 w-full items-center px-4 text-left text-sm text-ink hover:bg-[var(--brand-bg)] focus-visible:bg-[var(--brand-bg)]'
const TRIGGER_CLASS =
  'inline-flex min-h-12 max-w-[10rem] items-center gap-1 rounded-md px-2 text-sm font-semibold text-ink'

const LoginLink = ({ label }: { readonly label: string }): ReactElement => (
  <Link
    to="/login"
    data-testid="header-login-link"
    className="inline-flex min-h-12 items-center whitespace-nowrap rounded-md bg-brand-primary px-2.5 text-sm font-semibold text-surface"
  >
    {label}
  </Link>
)

function useDismiss(open: boolean, onClose: () => void): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) {
      return undefined
    }
    const handlePointer = (event: MouseEvent): void => {
      if (ref.current !== null && event.target instanceof Node && !ref.current.contains(event.target)) {
        onClose()
      }
    }
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('mousedown', handlePointer)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handlePointer)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open, onClose])
  return ref
}

/** Вход для гостя; для вошедшего — меню профиля с переходом в «Мои заказы» и выходом. */
export const UserMenu = (): ReactElement => {
  const { locale } = useLocale()
  const { t } = useT(locale)
  const user = useAuthStore((state) => state.user)
  const clear = useAuthStore((state) => state.clear)
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => {
    setOpen(false)
  })

  if (user === null) {
    return <LoginLink label={t('web.nav.login')} />
  }
  const displayName = user.fullName ?? user.phoneNumber ?? t('web.nav.account')
  return (
    <div ref={ref} className="relative" data-testid="user-menu">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="user-menu-trigger"
        className={TRIGGER_CLASS}
        onClick={() => {
          setOpen((value) => !value)
        }}
      >
        <span className="truncate">{displayName}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-10 mt-1 w-48 overflow-hidden rounded-md border border-line bg-surface shadow-md"
        >
          <Link
            to="/orders"
            role="menuitem"
            data-testid="user-menu-orders"
            className={MENU_ITEM_CLASS}
            onClick={() => {
              setOpen(false)
            }}
          >
            {t('web.nav.orders')}
          </Link>
          <button
            type="button"
            role="menuitem"
            data-testid="user-menu-logout"
            className={MENU_ITEM_CLASS}
            onClick={() => {
              setOpen(false)
              clear()
              void navigate('/')
            }}
          >
            {t('web.nav.logout')}
          </button>
        </div>
      ) : null}
    </div>
  )
}
