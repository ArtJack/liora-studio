import { Star } from "lucide-react";

// Reviews are shown, not collected: the public route that wrote them took no
// login and no moderation, so it was removed in the 2026-12 lock-down.

type Review = {
  id: string;
  author: string;
  rating: number;
  body: string;
  createdAt: string;
};

function Stars({ rating, size = 14 }: { rating: number; size?: number }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          size={size}
          className={i <= rating ? "fill-amber-400 text-amber-400" : "text-border"}
        />
      ))}
    </div>
  );
}

export function ReviewSection({
  reviews,
  averageRating,
}: {
  reviews: Review[];
  averageRating: number;
}) {
  return (
    <section className="mt-12 border-t border-border pt-10">
      {/* Summary bar */}
      <div>
        <h2 className="text-xs uppercase tracking-[0.22em] text-muted">Customer Reviews</h2>
        <div className="mt-2 flex items-center gap-3">
          {reviews.length > 0 ? (
            <>
              <Stars rating={Math.round(averageRating)} size={16} />
              <span className="text-sm text-foreground">
                {averageRating.toFixed(1)} out of 5
              </span>
              <span className="text-sm text-muted">
                ({reviews.length} review{reviews.length !== 1 ? "s" : ""})
              </span>
            </>
          ) : (
            <span className="text-sm text-muted">No reviews yet.</span>
          )}
        </div>
      </div>

      {/* Review list */}
      {reviews.length > 0 && (
        <div className="mt-8 space-y-4">
          {reviews.map((review) => (
            <div
              key={review.id}
              className="rounded-[20px] border border-border/70 bg-background/25 p-5"
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent/10 text-xs font-medium uppercase text-accent">
                    {review.author[0]}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground">{review.author}</p>
                    <p className="text-[11px] text-muted">
                      {new Date(review.createdAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                </div>
                <Stars rating={review.rating} />
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted">{review.body}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
