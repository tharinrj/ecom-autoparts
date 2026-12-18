import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Sparkles,
  Star,
  ThumbsUp,
  ThumbsDown,
  Car,
  RefreshCw,
  AlertCircle,
  Loader2,
  CheckCircle2,
  MessageSquareText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { api, ApiReview, ApiReviewSummary } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';

interface ReviewSummaryCardProps {
  productId: string;
  reviews: ApiReview[];
}

const STAR_LEVELS = ['5', '4', '3', '2', '1'] as const;

const SENTIMENT_META: Record<
  ApiReviewSummary['sentiment'],
  { label: string; badgeClassName: string }
> = {
  positive: {
    label: 'Mostly Positive',
    badgeClassName: 'bg-success/15 text-success border-success/30',
  },
  mixed: {
    label: 'Mixed Feedback',
    badgeClassName: 'bg-warning/15 text-warning border-warning/30',
  },
  negative: {
    label: 'Mostly Negative',
    badgeClassName: 'bg-destructive/15 text-destructive border-destructive/30',
  },
  neutral: {
    label: 'Rating Summary',
    badgeClassName: 'bg-secondary text-muted-foreground border-border',
  },
};

const ReviewSummaryCard: React.FC<ReviewSummaryCardProps> = ({ productId, reviews }) => {
  const { toast } = useToast();
  const [summaryData, setSummaryData] = useState<ApiReviewSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const localStats = useMemo(() => {
    const distribution: Record<'5' | '4' | '3' | '2' | '1', number> = {
      '5': 0,
      '4': 0,
      '3': 0,
      '2': 0,
      '1': 0,
    };

    let sum = 0;
    let commentCount = 0;

    for (const review of reviews) {
      const bucket = Math.min(5, Math.max(1, Math.round(review.rating))) as 1 | 2 | 3 | 4 | 5;
      distribution[String(bucket) as keyof typeof distribution] += 1;
      sum += review.rating;
      if (review.comment?.trim()) {
        commentCount += 1;
      }
    }

    const reviewCount = reviews.length;
    const averageRating = reviewCount > 0 ? Number((sum / reviewCount).toFixed(1)) : 0;

    return {
      reviewCount,
      commentCount,
      averageRating,
      ratingDistribution: distribution,
    };
  }, [reviews]);

  const reviewsSignature = useMemo(
    () =>
      reviews
        .map((review) => `${review.id}:${review.rating}:${review.comment?.trim() || ''}`)
        .join('|'),
    [reviews]
  );

  useEffect(() => {
    if (!productId || reviews.length === 0) {
      setSummaryData(null);
      setErrorMessage(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let active = true;

    const loadSummary = async () => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const result = await api.getProductReviewSummary(productId, {
          signal: controller.signal,
        });
        if (!active) return;
        setSummaryData(result);
      } catch (err: unknown) {
        if (!active || controller.signal.aborted) return;
        const message =
          err instanceof Error ? err.message : 'Unable to generate AI review summary right now.';
        setErrorMessage(message);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadSummary();

    return () => {
      active = false;
      controller.abort();
    };
  }, [productId, reviewsSignature, reviews.length]);

  const handleRefresh = useCallback(async () => {
    if (!productId || loading || refreshing) return;

    setRefreshing(true);
    setErrorMessage(null);
    try {
      const result = await api.generateProductReviewSummary(productId, { force: true });
      setSummaryData(result);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to refresh AI review summary right now.';
      // Keep an existing valid summary on screen instead of replacing it with an error state.
      if (!(summaryData?.status === 'ready' && summaryData.summary)) {
        setErrorMessage(message);
      }
      toast({
        title: 'Summary Unavailable',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setRefreshing(false);
    }
  }, [productId, loading, refreshing, summaryData, toast]);

  if (reviews.length === 0) {
    return null;
  }

  const displayStats = summaryData
    ? {
        reviewCount: summaryData.reviewCount,
        commentCount: summaryData.commentCount,
        averageRating: summaryData.averageRating,
        ratingDistribution: summaryData.ratingDistribution,
      }
    : localStats;

  const sentimentMeta = summaryData
    ? SENTIMENT_META[summaryData.sentiment] || SENTIMENT_META.neutral
    : null;

  const isBusy = loading || refreshing;
  const canRefresh = localStats.commentCount > 0 && !isBusy;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-card cyber-border rounded-xl p-6 mb-8"
    >
      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        {/* Deterministic Rating Breakdown */}
        <div className="flex flex-col justify-between border-b border-border/50 pb-6 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-6">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-display font-bold text-foreground">
                {displayStats.averageRating.toFixed(1)}
              </span>
              <span className="text-sm text-muted-foreground">/ 5.0</span>
            </div>

            <div className="flex items-center gap-1 mt-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`h-4 w-4 ${
                    star <= Math.round(displayStats.averageRating)
                      ? 'fill-yellow-500 text-yellow-500'
                      : 'text-muted-foreground'
                  }`}
                />
              ))}
            </div>

            <p className="text-xs text-muted-foreground mt-1.5">
              {displayStats.reviewCount} review{displayStats.reviewCount !== 1 ? 's' : ''}
              {displayStats.commentCount > 0
                ? ` · ${displayStats.commentCount} with comments`
                : ''}
            </p>
          </div>

          <div className="space-y-1.5 mt-5">
            {STAR_LEVELS.map((star) => {
              const count = displayStats.ratingDistribution[star] || 0;
              const pct =
                displayStats.reviewCount > 0
                  ? Math.round((count / displayStats.reviewCount) * 100)
                  : 0;
              return (
                <div key={star} className="flex items-center gap-2 text-xs">
                  <span className="w-6 text-muted-foreground tabular-nums">{star}★</span>
                  <div className="flex-1 h-2 rounded-full bg-secondary/70 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-yellow-500 transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-7 text-right text-muted-foreground tabular-nums">{count}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Gemini AI Summary Panel */}
        <div className="flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 text-sm font-display font-semibold text-foreground">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>AI Review Summary</span>
              </div>
              {sentimentMeta && summaryData?.status === 'ready' && (
                <Badge variant="outline" className={sentimentMeta.badgeClassName}>
                  {sentimentMeta.label}
                </Badge>
              )}
            </div>

            {localStats.commentCount > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleRefresh}
                disabled={!canRefresh}
                className="h-8 px-2.5 text-xs text-muted-foreground hover:text-primary"
              >
                <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
                {refreshing ? 'Refreshing...' : 'Refresh'}
              </Button>
            )}
          </div>

          {isBusy ? (
            <div className="flex flex-col items-start justify-center gap-3 py-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>Summarizing customer reviews with Gemini AI...</span>
              </div>
              <div className="w-full space-y-2">
                <div className="h-3 w-full rounded bg-secondary/70 animate-pulse" />
                <div className="h-3 w-5/6 rounded bg-secondary/60 animate-pulse" />
                <div className="h-3 w-2/3 rounded bg-secondary/50 animate-pulse" />
              </div>
            </div>
          ) : errorMessage ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-destructive">
                <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                <span>{errorMessage}</span>
              </div>
              {localStats.commentCount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRefresh}
                  className="shrink-0"
                >
                  Try Again
                </Button>
              )}
            </div>
          ) : summaryData?.status === 'ratings_only' ? (
            <div className="rounded-lg border border-border/60 bg-secondary/30 p-4 flex items-start gap-3">
              <MessageSquareText className="h-4 w-4 text-primary mt-0.5 flex-shrink-0" />
              <div className="space-y-1">
                <p className="text-sm text-foreground">{summaryData.summary}</p>
                <p className="text-xs text-muted-foreground">
                  Written customer comments will be summarized automatically once posted.
                </p>
              </div>
            </div>
          ) : summaryData?.status === 'ready' && summaryData.summary ? (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-foreground/90">{summaryData.summary}</p>

              {(summaryData.pros.length > 0 || summaryData.cons.length > 0) && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {summaryData.pros.length > 0 && (
                    <div className="rounded-lg border border-success/25 bg-success/5 p-3.5 space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-success flex items-center gap-1.5">
                        <ThumbsUp className="h-3.5 w-3.5" />
                        What Buyers Like
                      </h4>
                      <ul className="space-y-1.5">
                        {summaryData.pros.map((pro) => (
                          <li
                            key={pro}
                            className="text-xs text-foreground/90 flex items-start gap-2"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-success mt-0.5 flex-shrink-0" />
                            <span>{pro}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {summaryData.cons.length > 0 && (
                    <div className="rounded-lg border border-warning/25 bg-warning/5 p-3.5 space-y-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-warning flex items-center gap-1.5">
                        <ThumbsDown className="h-3.5 w-3.5" />
                        Things to Watch
                      </h4>
                      <ul className="space-y-1.5">
                        {summaryData.cons.map((con) => (
                          <li
                            key={con}
                            className="text-xs text-foreground/90 flex items-start gap-2"
                          >
                            <AlertCircle className="h-3.5 w-3.5 text-warning mt-0.5 flex-shrink-0" />
                            <span>{con}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {summaryData.fitmentNotes.length > 0 && (
                <div className="rounded-lg border border-primary/25 bg-primary/5 p-3.5 space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-primary flex items-center gap-1.5">
                    <Car className="h-3.5 w-3.5" />
                    Fitment &amp; Installation Notes
                  </h4>
                  <ul className="space-y-1">
                    {summaryData.fitmentNotes.map((note) => (
                      <li key={note} className="text-xs text-foreground/90 flex items-start gap-2">
                        <span className="text-primary mt-0.5">•</span>
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
            <span>
              AI-generated from customer reviews · verify vehicle compatibility before ordering
            </span>
            {summaryData?.generatedAt && (
              <span>
                Updated {new Date(summaryData.generatedAt).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default ReviewSummaryCard;
