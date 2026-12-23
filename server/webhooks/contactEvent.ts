import { z } from 'zod';

export const contactEventSchema = z.object({
  id: z.string().min(1),
  type: z.enum(['contact.created', 'contact.updated']),
  contact: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    email: z.email(),
    company: z.string(),
    updatedAt: z.iso.datetime(),
  }),
});

export type ContactEvent = z.infer<typeof contactEventSchema>;
export type CrmContact = ContactEvent['contact'];
