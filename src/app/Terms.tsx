import { useState, type ReactNode } from 'react'
import { Button, Modal } from '@/components/ui'
import { call } from '@/services/ipc'
import { patch } from '@/stores/app'
import terms from '../../TERMS.md?raw'
import privacy from '../../PRIVACY.md?raw'

/** Raise this when TERMS.md changes in a way people must agree to again. */
export const TERMS_VERSION = 1
export type LegalDoc = 'terms' | 'privacy'
const docs = { terms, privacy }

/** Just enough Markdown for our own documents: headings, lists and paragraphs. */
function Doc({ text }: { text: string }) {
  const out: ReactNode[] = []
  text.split(/\n{2,}/).slice(1).forEach((b, i) => {
    if (b.startsWith('## ')) out.push(<h3 key={i} className="mt-5 mb-1 font-semibold">{b.slice(3)}</h3>)
    else if (b.startsWith('- ')) out.push(<ul key={i} className="my-2 list-disc space-y-1 pl-5">{b.trim().split(/\n- /).map((l, k) => <li key={k}>{l.replace(/^- /, '')}</li>)}</ul>)
    else out.push(<p key={i} className="my-2">{b}</p>)
  })
  return <div className="max-w-[68ch] text-sm leading-relaxed select-text">{out}</div>
}
export const LegalDialog = ({ doc, onClose }: { doc: LegalDoc | null; onClose: () => void }) => <Modal open={!!doc} onClose={onClose} title={doc === 'privacy' ? 'Privacy' : 'Terms of use'} width={640}>{doc && <Doc text={docs[doc]} />}</Modal>

/** Shown before first use and again when the terms change. Closing it is not agreeing. */
export function Terms() {
  const [doc, setDoc] = useState<LegalDoc>('terms')
  return (
    <Modal open onClose={() => {}} closable={false} title={doc === 'terms' ? 'Terms of use' : 'Privacy'} width={640}
      footer={<><Button kind="ghost" className="mr-auto" onClick={() => setDoc(doc === 'terms' ? 'privacy' : 'terms')}>{doc === 'terms' ? 'Read the privacy page' : 'Back to the terms'}</Button><Button onClick={() => call('app_quit')}>Quit</Button><Button kind="primary" onClick={() => patch({ terms_accepted: TERMS_VERSION })}>Accept</Button></>}>
      <Doc text={docs[doc]} />
    </Modal>
  )
}
