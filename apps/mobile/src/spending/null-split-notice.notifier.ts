import type { SplitNoticeNotifier } from './spending.ports';

/** Tells nobody: the web, where there are no local notifications. */
export class NullSplitNoticeNotifier implements SplitNoticeNotifier {
  public notify(): Promise<void> {
    return Promise.resolve();
  }
}
