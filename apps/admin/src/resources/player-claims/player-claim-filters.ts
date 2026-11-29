import type { CrudFilters } from '@refinedev/core';

/** The inbox opens on the claims that still need a decision. */
export const DEFAULT_CLAIM_FILTERS: CrudFilters = [{ field: 'status', operator: 'eq', value: 'PENDING' }];
