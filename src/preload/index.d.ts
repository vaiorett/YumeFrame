import type { CanvasApi } from '../shared/types';

declare global {
  interface Window {
    yume: CanvasApi;
  }
}
