export const POST_VISIBILITIES = ['PUBLIC', 'MEMBERS', 'CONNECTIONS', 'COMMUNITY'] as const;
export type PostVisibility = (typeof POST_VISIBILITIES)[number];

export interface Post {
  id: string;
  author_id: string;
  community_id: string | null;
  content: string;
  visibility: PostVisibility;
  is_edited: boolean;
  is_hidden: boolean;
  hidden_by: string | null;
  hidden_reason: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface PostComment {
  id: string;
  post_id: string;
  parent_comment_id: string | null;
  author_id: string;
  content: string;
  is_hidden: boolean;
  hidden_by: string | null;
  hidden_reason: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
