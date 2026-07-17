import { inject, Injectable } from '@angular/core';

import { APP_CONFIG } from '../config/app-config';
import { joinUrl } from '../config/url-utils';

@Injectable({ providedIn: 'root' })
export class ApiUrlBuilder {
  private readonly config = inject(APP_CONFIG);

  build(path: string): string {
    return joinUrl(this.config.apiBaseUrl, path);
  }
}
