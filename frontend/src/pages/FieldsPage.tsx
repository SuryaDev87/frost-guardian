import { ArrowRight, MapPin, Plus, Sprout, Trash2, Users } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useI18n } from '../i18n'
import { useAppData } from '../state/AppDataContext'
import { FieldLocationLabel, LocationPicker } from '../components/LocationPicker'
import {
  Badge,
  Button,
  buttonStyles,
  Card,
  Checkbox,
  EmptyState,
  ErrorNotice,
  LoadingBlock,
  Modal,
  PageHeader,
  SelectMenu,
} from '../components/ui'
import { dataAdapter } from '../services/adapter'
import { CROP_STAGES, type Field, type FieldInput, type RiskLevel } from '../services/types'
import { cropLabel, riskTone, stageLabel } from '../lib/labels'
import type { SnowCapVariant } from '../components/SnowCap'
import { riskLevelFromDecision } from '../lib/risk'
import { cacheLocationName, resolveKnownOrCachedLocation } from '../lib/locations'

const fieldCaps: SnowCapVariant[] = ['top-left-long', 'top-right', 'long-2', 'short-2']

interface FormState {
  name: string
  crop: string
  stage: string
  lat: string
  lon: string
  location_name: string
  parent_name: string
  child_name: string
  contact_phone: string
  child_phone: string
  whatsapp_consent: boolean
}

const initialForm: FormState = {
  name: '',
  crop: 'mustard',
  stage: 'flowering',
  lat: '',
  lon: '',
  location_name: '',
  parent_name: '',
  child_name: '',
  contact_phone: '',
  child_phone: '',
  whatsapp_consent: false,
}

type FormErrors = Partial<Record<keyof FormState, string>>
type LocationInputMode = 'search' | 'coords'

export function FieldsPage() {
  const { t } = useI18n()
  const {
    fields,
    loadingFields,
    error,
    refresh,
    addField,
    deleteField,
    demoScenario,
  } = useAppData()
  const navigate = useNavigate()
  const [statuses, setStatuses] = useState<Record<string, RiskLevel>>({})
  const [modalOpen, setModalOpen] = useState(false)
  const [locationMode, setLocationMode] = useState<LocationInputMode>('search')
  const [form, setForm] = useState<FormState>(initialForm)
  const [errors, setErrors] = useState<FormErrors>({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [fieldToDelete, setFieldToDelete] = useState<Field | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const scenario = dataAdapter.isDemo ? demoScenario : undefined
    Promise.all(
      fields.map(async (field) => {
        try {
          const forecast = await dataAdapter.getForecast(field, scenario)
          const evaluation = await dataAdapter.evaluateRisk(
            forecast,
            field.crop,
            field.stage,
            false,
            field.field_id,
          )
          return [field.field_id, riskLevelFromDecision(evaluation.decision)] as const
        } catch {
          return null
        }
      }),
    ).then((results) => {
      if (cancelled) return
      const next: Record<string, RiskLevel> = {}
      for (const item of results) {
        if (item) next[item[0]] = item[1]
      }
      setStatuses(next)
    })
    return () => {
      cancelled = true
    }
  }, [fields, demoScenario])

  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  function validate(): FormErrors {
    const next: FormErrors = {}
    if (!form.name.trim()) next.name = t('fields.formNameError')
    if (!form.parent_name.trim()) next.parent_name = t('fields.formParentError')
    if (!form.child_name.trim()) next.child_name = t('fields.formChildError')
    const lat = Number(form.lat)
    if (form.lat.trim() === '' || Number.isNaN(lat) || lat < -90 || lat > 90) {
      next.lat = t('fields.formLatError')
    }
    const lon = Number(form.lon)
    if (form.lon.trim() === '' || Number.isNaN(lon) || lon < -180 || lon > 180) {
      next.lon = t('fields.formLonError')
    }
    return next
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const nextErrors = validate()
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    setSaving(true)
    setSaveError(null)
    const lat = Number(form.lat)
    const lon = Number(form.lon)
    const resolvedName =
      form.location_name.trim() || resolveKnownOrCachedLocation(lat, lon) || undefined
    if (resolvedName) {
      cacheLocationName(lat, lon, resolvedName)
    }
    const input: FieldInput = {
      name: form.name.trim(),
      parent_name: form.parent_name.trim(),
      child_name: form.child_name.trim(),
      crop: form.crop,
      stage: form.stage,
      lat,
      lon,
      location_name: resolvedName,
      contact_phone: form.contact_phone.trim() || undefined,
      child_phone: form.child_phone.trim() || undefined,
      whatsapp_consent: form.whatsapp_consent,
    }
    try {
      const created = await addField(input)
      setModalOpen(false)
      setForm(initialForm)
      navigate(`/fields/${created.field_id}`)
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : t('fields.formError'))
    } finally {
      setSaving(false)
    }
  }

  async function confirmDelete() {
    if (!fieldToDelete) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteField(fieldToDelete.field_id)
      setFieldToDelete(null)
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : t('fields.deleteError'))
    } finally {
      setDeleting(false)
    }
  }

  const parsedLat = Number(form.lat)
  const parsedLon = Number(form.lon)
  const coordsPreviewName =
    form.lat.trim() !== '' &&
    form.lon.trim() !== '' &&
    !Number.isNaN(parsedLat) &&
    !Number.isNaN(parsedLon)
      ? resolveKnownOrCachedLocation(parsedLat, parsedLon, form.location_name)
      : null

  return (
    <div>
      <PageHeader
        title={t('fields.title')}
        subtitle={t('fields.subtitle')}
        action={
          <Button size="lg" onClick={() => setModalOpen(true)}>
            <Plus size={18} aria-hidden="true" />
            {t('fields.add')}
          </Button>
        }
      />

      {loadingFields && fields.length === 0 ? (
        <LoadingBlock label={t('common.loading')} />
      ) : error && fields.length === 0 ? (
        <ErrorNotice
          title={t('common.errorTitle')}
          message={error || t('common.errorBody')}
          retryLabel={t('common.retry')}
          onRetry={refresh}
        />
      ) : fields.length === 0 ? (
        <EmptyState
          icon={<Sprout size={24} aria-hidden="true" />}
          title={t('fields.emptyTitle')}
          body={t('fields.emptyBody')}
          action={
            <Button size="lg" onClick={() => setModalOpen(true)}>
              <Plus size={18} aria-hidden="true" />
              {t('fields.add')}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {fields.map((field, index) => {
            const level = statuses[field.field_id]
            return (
              <Card
                key={field.field_id}
                interactive
                snowCap={fieldCaps[index % fieldCaps.length]}
                className="flex flex-col p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-bold">{field.name}</h2>
                    <p className="mt-0.5 text-sm text-muted">
                      <FieldLocationLabel
                        lat={field.lat}
                        lon={field.lon}
                        locationName={field.location_name}
                      />
                    </p>
                  </div>
                  {level ? (
                    <Badge tone={riskTone(level)}>
                      {level === 'warning'
                        ? t('decision.alert')
                        : level === 'watch'
                          ? t('decision.recheck')
                          : t('decision.ignore')}
                    </Badge>
                  ) : null}
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-cream-100 p-3.5 text-sm">
                  <div>
                    <dt className="text-xs font-semibold text-muted">{t('fields.crop')}</dt>
                    <dd className="mt-0.5 font-semibold">{cropLabel(t, field.crop)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted">{t('fields.stage')}</dt>
                    <dd className="mt-0.5 font-semibold">{stageLabel(t, field.stage)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted">{t('fields.family')}</dt>
                    <dd className="mt-0.5 font-semibold">
                      {field.parent_name} / {field.child_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted">
                      {dataAdapter.isDemo ? t('fields.monitoredTime') : t('fields.lastMonitored')}
                    </dt>
                    <dd className="mt-0.5 font-semibold">
                      {dataAdapter.isDemo ? t('common.today') : t('common.notAvailable')}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <Link
                      to={`/fields/${field.field_id}`}
                      className={buttonStyles('secondary', 'md')}
                    >
                      {t('common.viewDetails')}
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                    <Link to="/forecast" className={buttonStyles('ghost', 'md')}>
                      {t('fields.viewForecast')}
                    </Link>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      setDeleteError(null)
                      setFieldToDelete(field)
                    }}
                    aria-label={`${t('fields.delete')}: ${field.name}`}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    {t('fields.delete')}
                  </Button>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        size="wide"
        title={t('fields.formTitle')}
        onClose={() => setModalOpen(false)}
      >
        <p className="mb-4 text-sm text-muted">{t('fields.formSub')}</p>
        {saveError ? (
          <div className="mb-4">
            <ErrorNotice
              title={t('fields.formError')}
              message={saveError}
              retryLabel={t('common.close')}
              onRetry={() => setSaveError(null)}
            />
          </div>
        ) : null}
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
            <div className="space-y-4">
              <div>
                <label className="fg-label" htmlFor="field-name">
                  {t('fields.formName')} <span className="text-danger-600">*</span>
                </label>
                <input
                  id="field-name"
                  className="fg-input"
                  value={form.name}
                  onChange={(event) => updateField('name', event.target.value)}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby="field-name-help field-name-error"
                  placeholder="Papa's mustard field"
                />
                <p id="field-name-help" className="fg-help">
                  {t('fields.formNameHelp')}
                </p>
                {errors.name ? (
                  <p id="field-name-error" className="fg-error">
                    {errors.name}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="fg-label" htmlFor="field-crop">
                    {t('fields.formCrop')}
                  </label>
                  <SelectMenu
                    id="field-crop"
                    value={form.crop}
                    ariaLabel={t('fields.formCrop')}
                    onChange={(crop) => {
                      updateField('crop', crop)
                      updateField('stage', CROP_STAGES[crop]?.[0] ?? '')
                    }}
                    options={Object.keys(CROP_STAGES).map((crop) => ({
                      value: crop,
                      label: cropLabel(t, crop),
                    }))}
                  />
                </div>
                <div>
                  <label className="fg-label" htmlFor="field-stage">
                    {t('fields.formStage')}
                  </label>
                  <SelectMenu
                    id="field-stage"
                    value={form.stage}
                    ariaLabel={t('fields.formStage')}
                    onChange={(stage) => updateField('stage', stage)}
                    options={(CROP_STAGES[form.crop] ?? []).map((stage) => ({
                      value: stage,
                      label: stageLabel(t, stage),
                    }))}
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-cream-300 bg-cream-50/70 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-charcoal">
                    <MapPin size={15} className="text-sky-600" aria-hidden="true" />
                    {t('fields.location')}
                  </span>
                  <div
                    role="group"
                    aria-label={t('fields.location')}
                    className="inline-flex rounded-xl border border-cream-300 bg-surface p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setLocationMode('search')}
                      aria-pressed={locationMode === 'search'}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                        locationMode === 'search'
                          ? 'bg-[#145333] text-white'
                          : 'text-charcoal hover:bg-cream-200/70'
                      }`}
                    >
                      {t('fields.locationModeSearch')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocationMode('coords')}
                      aria-pressed={locationMode === 'coords'}
                      className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                        locationMode === 'coords'
                          ? 'bg-[#145333] text-white'
                          : 'text-charcoal hover:bg-cream-200/70'
                      }`}
                    >
                      {t('fields.locationModeCoords')}
                    </button>
                  </div>
                </div>

                {locationMode === 'search' ? (
                  <div>
                    <LocationPicker
                      lat={form.lat}
                      lon={form.lon}
                      locationName={form.location_name}
                      onSelect={(next) => {
                        setForm((current) => ({
                          ...current,
                          lat: next.lat,
                          lon: next.lon,
                          location_name: next.locationName,
                        }))
                        setErrors((current) => ({ ...current, lat: undefined, lon: undefined }))
                      }}
                    />
                    {errors.lat || errors.lon ? (
                      <p className="fg-error">{errors.lat || errors.lon}</p>
                    ) : null}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="fg-label" htmlFor="field-lat">
                          {t('fields.formLat')} <span className="text-danger-600">*</span>
                        </label>
                        <input
                          id="field-lat"
                          className="fg-input"
                          inputMode="decimal"
                          value={form.lat}
                          onChange={(event) => {
                            updateField('lat', event.target.value)
                            updateField('location_name', '')
                          }}
                          aria-invalid={Boolean(errors.lat)}
                          aria-describedby="field-lat-help field-lat-error"
                          placeholder="26.2183"
                        />
                        <p id="field-lat-help" className="fg-help">
                          {t('fields.formLatHelp')}
                        </p>
                        {errors.lat ? (
                          <p id="field-lat-error" className="fg-error">
                            {errors.lat}
                          </p>
                        ) : null}
                      </div>
                      <div>
                        <label className="fg-label" htmlFor="field-lon">
                          {t('fields.formLon')} <span className="text-danger-600">*</span>
                        </label>
                        <input
                          id="field-lon"
                          className="fg-input"
                          inputMode="decimal"
                          value={form.lon}
                          onChange={(event) => {
                            updateField('lon', event.target.value)
                            updateField('location_name', '')
                          }}
                          aria-invalid={Boolean(errors.lon)}
                          aria-describedby="field-lon-help field-lon-error"
                          placeholder="78.1828"
                        />
                        <p id="field-lon-help" className="fg-help">
                          {t('fields.formLonHelp')}
                        </p>
                        {errors.lon ? (
                          <p id="field-lon-error" className="fg-error">
                            {errors.lon}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    {coordsPreviewName ? (
                      <p className="flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700">
                        <MapPin size={14} aria-hidden="true" />
                        {coordsPreviewName}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="fg-label" htmlFor="field-parent">
                    {t('fields.formParent')} <span className="text-danger-600">*</span>
                  </label>
                  <input
                    id="field-parent"
                    className="fg-input"
                    value={form.parent_name}
                    onChange={(event) => updateField('parent_name', event.target.value)}
                    aria-invalid={Boolean(errors.parent_name)}
                    aria-describedby="field-parent-help field-parent-error"
                  />
                  <p id="field-parent-help" className="fg-help">
                    {t('fields.formParentHelp')}
                  </p>
                  {errors.parent_name ? (
                    <p id="field-parent-error" className="fg-error">
                      {errors.parent_name}
                    </p>
                  ) : null}
                </div>
                <div>
                  <label className="fg-label" htmlFor="field-child">
                    {t('fields.formChild')} <span className="text-danger-600">*</span>
                  </label>
                  <input
                    id="field-child"
                    className="fg-input"
                    value={form.child_name}
                    onChange={(event) => updateField('child_name', event.target.value)}
                    aria-invalid={Boolean(errors.child_name)}
                    aria-describedby="field-child-help field-child-error"
                  />
                  <p id="field-child-help" className="fg-help">
                    {t('fields.formChildHelp')}
                  </p>
                  {errors.child_name ? (
                    <p id="field-child-error" className="fg-error">
                      {errors.child_name}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="rounded-2xl border border-cream-300 bg-cream-50 p-4">
                <p className="flex items-center gap-2 text-sm font-bold text-charcoal">
                  <Users size={16} className="text-forest-700" aria-hidden="true" />
                  {t('fields.family')} ({t('common.optional')})
                </p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="fg-label" htmlFor="field-phone">
                      {t('fields.formPhone')}
                    </label>
                    <input
                      id="field-phone"
                      className="fg-input"
                      inputMode="tel"
                      value={form.contact_phone}
                      onChange={(event) => updateField('contact_phone', event.target.value)}
                      aria-describedby="field-phone-help"
                    />
                    <p id="field-phone-help" className="fg-help">
                      {t('fields.formPhoneHelp')}
                    </p>
                  </div>
                  <div>
                    <label className="fg-label" htmlFor="field-child-phone">
                      {t('fields.formChildPhone')}
                    </label>
                    <input
                      id="field-child-phone"
                      className="fg-input"
                      inputMode="tel"
                      value={form.child_phone}
                      onChange={(event) => updateField('child_phone', event.target.value)}
                      aria-describedby="field-child-phone-help"
                    />
                    <p id="field-child-phone-help" className="fg-help">
                      {t('fields.formChildPhoneHelp')}
                    </p>
                  </div>
                </div>
                <div className="mt-2">
                  <Checkbox
                    label={t('fields.formWhatsappConsent')}
                    hint={t('fields.formWhatsappConsentHelp')}
                    checked={form.whatsapp_consent}
                    onChange={(value) => updateField('whatsapp_consent', value)}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-cream-300/80 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-muted">
              {!dataAdapter.isDemo ? t('fields.nameLocalNote') : null}
            </div>
            <div className="flex flex-col-reverse gap-3 sm:flex-row">
              <Button variant="secondary" size="lg" onClick={() => setModalOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" size="lg" disabled={saving}>
                {saving ? t('fields.formSaving') : t('fields.formSubmit')}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(fieldToDelete)}
        title={t('fields.deleteConfirmTitle')}
        onClose={() => !deleting && setFieldToDelete(null)}
      >
        {fieldToDelete ? (
          <div className="space-y-4">
            <p className="text-sm text-charcoal">
              {t('fields.deleteConfirmBody', { name: fieldToDelete.name })}
            </p>
            {deleteError ? (
              <ErrorNotice
                title={t('fields.deleteError')}
                message={deleteError}
                retryLabel={t('common.close')}
                onRetry={() => setDeleteError(null)}
              />
            ) : null}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button
                variant="secondary"
                disabled={deleting}
                onClick={() => setFieldToDelete(null)}
              >
                {t('common.cancel')}
              </Button>
              <Button variant="danger" disabled={deleting} onClick={confirmDelete}>
                <Trash2 size={16} aria-hidden="true" />
                {deleting ? t('fields.deleting') : t('fields.delete')}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
