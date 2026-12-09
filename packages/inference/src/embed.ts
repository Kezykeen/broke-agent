// F7: embeddings for clustering. voyage-4-lite, 512 dimensions, claim sentence only.
import type { Embed } from '@broke-agent/contracts';

export const embed: Embed = async (_texts) => {
  // TODO: call the Voyage embeddings API (VOYAGE_API_KEY) with output_dimension 512.
  throw new Error('embed() not implemented yet');
};
