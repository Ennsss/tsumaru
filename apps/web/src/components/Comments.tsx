import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, timeAgo, type Comment, type PageResult } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Spinner } from "./ui";

export function Comments({ type, sourceId, targetId }: { type: "manga" | "chapter"; sourceId: string; targetId: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = ["comments", type, sourceId, targetId];
  const path = `/api/comments/${type}/${sourceId}/${targetId}`;
  const q = useQuery({ queryKey: key, queryFn: () => api<PageResult<Comment>>(path) });
  const [body, setBody] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const post = useMutation({
    mutationFn: () => api<Comment>(path, { method: "POST", json: { body } }),
    onSuccess: () => { setBody(""); setErr(null); qc.invalidateQueries({ queryKey: key }); },
    onError: (e: Error) => setErr(e.message),
  });
  const del = useMutation({
    mutationFn: (id: string) => api(`/api/comments/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  return (
    <section className="space-y-4" id="comments">
      <h2 className="text-lg font-bold">Comments {q.data ? <span className="text-sm font-normal text-muted">({q.data.items.length}{q.data.hasMore ? "+" : ""})</span> : null}</h2>
      {user ? (
        <form onSubmit={(e) => { e.preventDefault(); if (body.trim()) post.mutate(); }} className="space-y-2">
          <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={3} placeholder="Share your thoughts..." className="input resize-y" data-testid="comment-input" />
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{err ? <span className="text-accent">{err}</span> : `${body.length}/2000`}</span>
            <button className="btn-accent" disabled={!body.trim() || post.isPending}>Post</button>
          </div>
        </form>
      ) : (
        <div className="rounded-lg bg-bg-2 p-3 text-sm text-muted"><Link to="/login" className="text-accent">Sign in</Link> to join the discussion.</div>
      )}
      {q.isLoading && <Spinner />}
      <ul className="space-y-3">
        {q.data?.items.map((c) => (
          <li key={c.id} className="rounded-xl bg-bg-2 p-3" data-testid="comment">
            <div className="mb-1 flex items-center gap-2 text-xs text-muted">
              <span className="font-semibold text-text">{c.username}</span>
              <span>{timeAgo(c.createdAt)}</span>
              {user?.id === c.userId && <button onClick={() => del.mutate(c.id)} className="ml-auto hover:text-accent">Delete</button>}
            </div>
            <div className="whitespace-pre-wrap break-words text-sm">{c.body}</div>
          </li>
        ))}
        {q.data && q.data.items.length === 0 && <li className="text-sm text-muted">No comments yet.</li>}
      </ul>
    </section>
  );
}
