import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createBackupBundle, triggerFileDownload } from '@/lib/backup';
import { Button } from '@/components/ui/button';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Top-level error boundary that prevents silent white-screens and lets users export an emergency backup.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled application error:', error, info);
  }

  handleEmergencyBackup = () => {
    try {
      const bundle = createBackupBundle({ includeSecrets: false });
      const dateStr = new Date().toISOString().split('T')[0];
      triggerFileDownload(
        `budget-tracker-emergency-backup-${dateStr}.json`,
        JSON.stringify(bundle, null, 2),
        'application/json',
      );
    } catch (err) {
      console.error('Emergency backup failed:', err);
      alert('Could not export database: ' + (err instanceof Error ? err.message : 'Unknown error'));
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background p-6">
          <div className="max-w-md w-full rounded-xl border bg-card p-6 shadow-lg space-y-4">
            <div className="space-y-1">
              <h1 className="text-xl font-semibold">Something went wrong</h1>
              <p className="text-sm text-muted-foreground">
                The app ran into an unexpected error. Your local database is intact in this browser.
              </p>
            </div>
            <div className="rounded-md bg-muted p-3 text-xs font-mono text-muted-foreground break-words">
              {this.state.errorMessage}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={this.handleEmergencyBackup}>
                Download Emergency Backup
              </Button>
              <Button onClick={() => window.location.reload()}>
                Reload App
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
