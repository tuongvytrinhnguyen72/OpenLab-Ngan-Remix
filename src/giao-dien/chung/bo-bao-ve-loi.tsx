import React from 'react';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Đã xảy ra sự cố không mong muốn trong giao diện.';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  override componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[OpenLab 3D] Runtime UI error:', error, info);
  }

  private handleRetryRender = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleReloadPage = (): void => {
    if (typeof window === 'undefined') return;
    try {
      window.location.reload();
    } catch {
      // Fallback handled below
    }
    window.setTimeout(() => {
      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('_reload', String(Date.now()));
        window.location.replace(nextUrl.toString());
      } catch {
        window.location.href = window.location.href;
      }
    }, 350);
  };

  override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen w-full bg-[#081222] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl border border-sky-500/40 bg-[#0F1E36] p-6 shadow-2xl space-y-4">
          <div className="space-y-1.5">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-xs font-bold">
              Bảo vệ ổn định hệ thống OpenLab 3D
            </span>
            <h1 className="text-xl font-black text-white">
              Hệ thống vừa tự động ngăn một sự cố hiển thị
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Dữ liệu dự án của bạn vẫn được giữ nguyên. Bạn có thể khôi phục
              lại khung làm việc hoặc tải lại trang để tiếp tục.
            </p>
          </div>

          {this.state.errorMessage && (
            <div className="rounded-lg bg-[#081324] border border-slate-700/80 px-3 py-2 text-xs font-mono text-slate-300 break-words">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={this.handleRetryRender}
              className="px-4 py-2 rounded-lg bg-[#1E6BFF] hover:bg-[#1557D6] text-white text-sm font-extrabold cursor-pointer transition-colors"
            >
              Thử khôi phục ngay
            </button>
            <button
              type="button"
              onClick={this.handleReloadPage}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-sm font-bold cursor-pointer transition-colors"
            >
              Tải lại trang
            </button>
          </div>
        </div>
      </div>
    );
  }
}
