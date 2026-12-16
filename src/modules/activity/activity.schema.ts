import { z } from 'zod';
import { ACTIVITY_ACTIONS } from '../../contracts/index.js';
import { dateKey, optionalQuery, pageQuery } from '../../utils/zod.js';

export const activityQuery = pageQuery.extend({
  userId: optionalQuery(z.string().max(100)),
  action: optionalQuery(z.enum(ACTIVITY_ACTIONS)),
  from: optionalQuery(dateKey()),
  to: optionalQuery(dateKey()),
  format: optionalQuery(z.enum(['json', 'csv'])),
});

export const listActivitySchema = { query: activityQuery };
