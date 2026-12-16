import type { AuthStatusDTO } from '../../../../shared/ipc'
import { useText } from '../../hooks/useText'
import { failure, type AccountActions } from './accountActions'
import { ActionRow, ConfirmRow } from './actions'
import { Row, Section } from './controls'

export function AccountTab({
  auth,
  actions
}: {
  auth: AuthStatusDTO
  actions: AccountActions
}): React.JSX.Element {
  const t = useText().settings.account
  const email = auth.userEmail ?? ''
  return (
    <>
      <Section title={t.profile}>
        <Row
          id="account-profile"
          label={auth.displayName ?? email}
          hint={auth.displayName ? email : undefined}
        />
        <ActionRow
          label={t.signOut}
          hint={t.signOutHint}
          button={t.signOut}
          onRun={async () => failure(await actions.signOut())}
        />
        <ConfirmRow
          label={t.signOutAll}
          hint={t.signOutAllHint}
          button={t.signOutAllConfirm}
          question={t.signOutAllText}
          confirm={t.signOutAllConfirm}
          onConfirm={async () => failure(await actions.signOutEverywhere())}
        />
      </Section>
      <Section title={t.data}>
        <ActionRow
          label={t.export}
          hint={t.exportHint}
          button={t.exportRun}
          onRun={async () =>
            (await window.api.exportData()) ? { ok: true, text: t.exported } : null
          }
        />
        <ConfirmRow
          label={t.clear}
          hint={t.clearHint}
          button={t.clearRun}
          question={t.clearText}
          confirm={t.clearRun}
          onConfirm={async () => {
            await window.api.deleteAllConversations()
            actions.historyDeleted()
            return { ok: true, text: t.cleared }
          }}
        />
        <ConfirmRow
          label={t.remove}
          hint={t.removeHint}
          button={t.remove}
          question={t.removeText(email)}
          confirm={t.removeRun}
          typed={{ label: t.emailLabel, text: email }}
          onConfirm={async () => failure(await actions.deleteAccount())}
        />
      </Section>
    </>
  )
}
