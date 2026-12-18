import { useMemo } from 'react'
import type { AuthStatusDTO, CalendarStatusDTO } from '../../../../shared/ipc'
import { useAction } from '../../hooks/useAction'
import type { AccountControls } from '../../hooks/useAccountSettings'
import { useText } from '../../hooks/useText'
import { timeZoneGroups } from '../../utils/timeZones'
import { failure, type AccountActions } from './accountActions'
import { ConfirmRow } from './actions'
import { Button, OutcomeText, Row, Section, SelectRow, SwitchRow } from './controls'

interface CalendarTabProps {
  account: AccountControls | null
  auth: AuthStatusDTO
  calendar: CalendarStatusDTO | null
  /** The browser is open for the user to sign in with Google. */
  signingIn: boolean
  actions: AccountActions
}

const EVENT_MINUTES = [15, 30, 45, 60, 90, 120]

export function CalendarTab({ account, ...source }: CalendarTabProps): React.JSX.Element {
  const messages = useText()
  const t = messages.settings.calendar
  return (
    <>
      <Section title={t.source}>
        <GoogleRow {...source} />
      </Section>
      {account && (
        <Section title={t.events}>
          <TimeZoneRow account={account} />
          <SelectRow
            label={t.length}
            hint={t.lengthHint}
            error={account.errors.defaultEventMinutes}
            value={String(account.value.defaultEventMinutes)}
            options={[...new Set([...EVENT_MINUTES, account.value.defaultEventMinutes])]
              .sort((a, b) => a - b)
              .map((minutes) => ({
                value: String(minutes),
                label: messages.duration(minutes * 60)
              }))}
            onChange={(value) => void account.save({ defaultEventMinutes: Number(value) })}
          />
          <SwitchRow
            label={t.confirmation}
            hint={account.value.requireConfirmation ? t.confirmationOn : t.confirmationOff}
            error={account.errors.requireConfirmation}
            checked={account.value.requireConfirmation}
            onChange={(requireConfirmation) => void account.save({ requireConfirmation })}
          />
        </Section>
      )}
    </>
  )
}

function TimeZoneRow({ account }: { account: AccountControls }): React.JSX.Element {
  const t = useText().settings.calendar
  const { timeZone } = account.value
  const zones = useMemo(
    () => timeZoneGroups(timeZone, t.timeZoneRegions),
    [timeZone, t.timeZoneRegions]
  )
  return (
    <SelectRow
      label={t.timeZone}
      error={account.errors.timeZone}
      value={timeZone}
      options={zones}
      onChange={(next) => void account.save({ timeZone: next })}
    />
  )
}

function GoogleRow({
  auth,
  calendar,
  signingIn,
  actions
}: Omit<CalendarTabProps, 'account'>): React.JSX.Element {
  const { settings } = useText()
  const t = settings.calendar
  const { outcome, run } = useAction()
  const google = (calendar?.mode ?? auth.calendarProvider) === 'google'
  const lost = calendar?.reauthRequired === true

  if (google && !lost && !signingIn)
    return (
      <ConfirmRow
        label={t.google}
        spot="google"
        hint={t.googleOn(calendar?.userEmail ?? auth.userEmail ?? '')}
        button={t.disconnect}
        question={t.disconnectText}
        confirm={t.disconnect}
        onConfirm={async () => failure(await actions.disconnectGoogle())}
      />
    )

  const available = auth.isConfigured !== false
  function state(): string {
    if (signingIn) return t.connecting
    if (lost) return t.googleLost
    return available ? t.googleOff : t.googleUnavailable
  }
  return (
    <Row
      label={t.google}
      hint={state()}
      id="google-calendar"
      spot="google"
      below={<OutcomeText outcome={outcome} />}
    >
      {signingIn ? (
        <Button onClick={actions.cancelConnect}>{settings.cancel}</Button>
      ) : (
        (available || lost) && (
          <Button
            kind="primary"
            onClick={() => void run(async () => failure(await actions.connectGoogle()))}
          >
            {lost ? t.reconnect : t.connect}
          </Button>
        )
      )}
    </Row>
  )
}
