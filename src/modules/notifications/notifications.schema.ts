import { z } from 'zod';
import { NOTIFICATION_TYPES } from '../../contracts/index.js';
import { optionalQuery, pageQuery, queryBool } from '../../utils/zod.js';

export const listNotificationsSchema = {
  query: pageQuery.extend({
    unreadOnly: optionalQuery(queryBool),
    type: optionalQuery(z.enum(NOTIFICATION_TYPES)),
  }),
};

export const markReadSchema = {
  body: z.union([z.object({ all: z.literal(true) }), z.object({ ids: z.array(z.string().min(1).max(100)).max(500) })]),
};
