import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const dateStringSchema = z
  .union([z.string(), z.date()])
  .transform((value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value))
  .refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value), {
    message: 'date 必须为 YYYY-MM-DD 格式',
  });

const notes = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/notes' }),
  schema: z.object({
    title: z.string().min(1),
    date: dateStringSchema,
    type: z.enum(['intel', 'note', 'blog']),
    maturity: z.enum(['seedling', 'budding', 'evergreen']),
    track: z.enum(['frontier', 'domain', 'architecture', 'coding']),
    labs: z.array(z.string()).default([]),
    tags: z.array(z.string()).default([]),
    summary: z.string().min(1),
    sourceUrl: z.string().url().optional(),
    published: z.boolean().default(false),
    relatedSkills: z.array(z.string()).default([]),
  }),
});

export const collections = {
  notes,
};
