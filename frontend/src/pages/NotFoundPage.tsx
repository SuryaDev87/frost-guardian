import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { buttonStyles, EmptyState } from '../components/ui'

export function NotFoundPage() {
  const { t } = useI18n()
  return (
    <EmptyState
      title={t('notFound.title')}
      body={t('notFound.body')}
      action={
        <Link to="/dashboard" className={buttonStyles('primary', 'lg')}>
          {t('notFound.cta')}
        </Link>
      }
    />
  )
}
