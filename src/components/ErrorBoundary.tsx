import { Component, type ReactNode } from 'react';
import { isConnectionLost, reloadOnce } from '../db/recovery';

interface State { error: Error | null }

/** Вместо белого экрана — понятное сообщение, текст ошибки и перезапуск. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    // Потеря соединения с базой на iOS лечится перезагрузкой — делаем её сами.
    if (isConnectionLost(error)) reloadOnce();
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const text = `${error.name}: ${error.message}`;
    return (
      <div className="card stack" role="alert" style={{ marginTop: 24 }}>
        <h2>Что-то пошло не так</h2>
        <p>Данные сохранены. Обычно помогает перезапуск.</p>
        <button className="btn-primary" onClick={() => location.reload()}>Перезапустить</button>
        <p className="small muted">Если повторяется — пришлите разработчику этот текст:</p>
        <pre className="small" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: 0, userSelect: 'all' }}>{text}</pre>
      </div>
    );
  }
}
