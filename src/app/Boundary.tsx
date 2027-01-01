import { Component, type ReactNode } from 'react'

export class Boundary extends Component<{ children: ReactNode; silent?: boolean }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    // Overlay windows reload themselves rather than leave a message on the desktop.
    if (this.props.silent) { setTimeout(() => location.reload(), 5000); return null }
    return <div className="grid h-full place-items-center p-10 text-center"><div><p className="mb-1 text-lg font-semibold">This page stopped working</p><p className="mb-4 text-sm text-muted">{this.state.error.message}</p><button className="rounded-control bg-accent px-4 py-2 text-sm text-on-accent" onClick={() => this.setState({ error: null })}>Reload page</button></div></div>
  }
}
