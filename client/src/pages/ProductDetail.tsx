import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ShoppingCart, Star, ChevronLeft, Check, Package,
  Truck, Shield, MessageSquare, Loader2, Car, AlertCircle, Trash2, Pencil, X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import Navbar from '@/components/layout/Navbar';
import ReviewSummaryCard from '@/components/products/ReviewSummaryCard';
import { useStore } from '@/store/useStore';
import { useAuth } from '@/hooks/useAuth';
import { api, ApiProduct, ApiReview } from '@/lib/api';
import { formatLKR } from '@/lib/currency';
import { useToast } from '@/hooks/use-toast';
import { useSeo, absoluteUrl } from '@/hooks/useSeo';

const ProductDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { addToCart, userVehicle } = useStore();
  const { user, profile } = useAuth();
  const { toast } = useToast();

  const [product, setProduct] = useState<ApiProduct | null>(null);
  const [reviews, setReviews] = useState<ApiReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [editRating, setEditRating] = useState(5);
  const [editComment, setEditComment] = useState('');
  const [savingEditId, setSavingEditId] = useState<string | null>(null);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState('');

  const seoProductId = product?.id || product?._id || id || '';
  useSeo({
    title: product ? `${product.name} — ${product.category?.name || 'Auto Parts'}` : 'Product',
    description: product
      ? (
          product.description ||
          `Buy ${product.name} from ${product.shop?.name || 'a verified seller'} on AutoMatrix.`
        ).slice(0, 300)
      : undefined,
    path: seoProductId ? `/product/${seoProductId}` : undefined,
    image: product?.imageUrl,
    type: 'product',
    noindex: !loading && !product,
    jsonLd: product
      ? {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: product.name,
          description: product.description || undefined,
          image: product.imageUrl ? absoluteUrl(product.imageUrl) : undefined,
          sku: product.sku || undefined,
          category: product.category?.name || undefined,
          offers: {
            '@type': 'Offer',
            price: product.price,
            priceCurrency: 'LKR',
            availability:
              product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            url: absoluteUrl(`/product/${seoProductId}`),
            seller: { '@type': 'Organization', name: product.shop?.name || 'AutoMatrix' },
          },
          aggregateRating:
            product.reviewCount && product.rating
              ? {
                  '@type': 'AggregateRating',
                  ratingValue: product.rating,
                  reviewCount: product.reviewCount,
                }
              : undefined,
        }
      : null,
  });

  useEffect(() => {
    const fetchProduct = async () => {
      if (!id) {
        setLoading(false);
        return;
      }

      const isObjectId = /^[a-fA-F0-9]{24}$/.test(id);
      if (!isObjectId) {
        setProduct(null);
        setLoading(false);
        return;
      }

      try {
        const productData = await api.getProduct(id);
        setProduct(productData);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        console.error('Failed to fetch product:', message);
        setProduct(null);
        setLoading(false);
        return;
      }

      try {
        const reviewsData = await api.getProductReviews(id);
        setReviews(reviewsData || []);
      } catch {
        // Reviews endpoints are optional in current backend; do not block product details.
        setReviews([]);
      }

      setLoading(false);
    };

    fetchProduct();
  }, [id]);

  const handleAddToCart = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!product) return;

    if (!user) {
      toast({
        title: 'Sign In Required',
        description: 'Please sign in to add items to cart.',
        variant: 'destructive',
      });
      navigate('/auth/customer');
      return;
    }

    try {
      await addToCart({
        id: product.id || product._id || '',
        product: {
          id: product.id || product._id || '',
          name: product.name,
          description: product.description || '',
          price: product.price,
          image: product.imageUrl || '/placeholder.svg',
          category: product.category?.name || 'Uncategorized',
          brand: '',
          shopId: product.shopId,
          shopName: product.shop?.name || 'Unknown Shop',
          stock: product.stock,
          compatibleVehicles: product.compatibleVariants || [],
          rating: 0,
          reviewCount: 0,
          sku: product.sku || '',
        },
        quantity: 1
      });

      toast({
        title: 'Added to Cart',
        description: `${product.name} has been added to your cart.`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to add to cart';
      toast({
        title: 'Could not add to cart',
        description: message,
        variant: 'destructive',
      });
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!product || !user) {
      toast({
        title: 'Sign In Required',
        description: 'Please sign in to manage your review.',
        variant: 'destructive',
      });
      return;
    }

    const review = reviews.find((item) => item.id === reviewId);
    const isOwner = review && (String(review.user?.id || review.userId) === String(user.id));

    if (!isOwner) {
      toast({
        title: 'Action Not Allowed',
        description: 'You can only delete your own review.',
        variant: 'destructive',
      });
      return;
    }

    setDeletingReviewId(reviewId);

    try {
      const productId = product.id || product._id || '';
      await api.deleteReview(productId, reviewId);
      setReviews((prev) => prev.filter((item) => item.id !== reviewId));
      toast({
        title: 'Review Deleted',
        description: 'Your review has been removed.',
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to delete review';
      toast({
        title: 'Error',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setDeletingReviewId(null);
    }
  };

  const handleStartEdit = (review: ApiReview) => {
    setEditingReviewId(review.id);
    setEditRating(review.rating);
    setEditComment(review.comment || '');
  };

  const handleCancelEdit = () => {
    setEditingReviewId(null);
    setEditRating(5);
    setEditComment('');
  };

  const handleSaveEdit = async (reviewId: string) => {
    if (!product || !user) return;

    setSavingEditId(reviewId);
    try {
      const productId = product.id || product._id || '';
      const updated = await api.updateReview(productId, reviewId, {
        rating: editRating,
        comment: editComment || undefined,
      });
      setReviews((prev) => prev.map((r) => (r.id === reviewId ? updated : r)));
      toast({ title: 'Review Updated', description: 'Your review has been saved.' });
      handleCancelEdit();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update review';
      toast({ title: 'Error', description: message, variant: 'destructive' });
    } finally {
      setSavingEditId(null);
    }
  };

  const handleSubmitReview = async () => {
    if (!user || !product) {
      toast({
        title: 'Sign In Required',
        description: 'Please sign in to leave a review.',
        variant: 'destructive',
      });
      return;
    }

    setSubmittingReview(true);

    try {
      const productId = product.id || product._id || '';
      await api.createProductReview(productId, {
        rating: newRating,
        comment: newComment || undefined,
      });

      toast({
        title: 'Review Submitted',
        description: 'Thank you for your feedback!',
      });

      // Refresh reviews
      const reviewsData = await api.getProductReviews(productId);
      setReviews(reviewsData || []);

      setNewComment('');
      setNewRating(5);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to submit review';
      toast({
        title: 'Error',
        description: message,
        variant: 'destructive',
      });
    }

    setSubmittingReview(false);
  };

  const averageRating = reviews.length > 0
    ? reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length
    : 0;

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="flex items-center justify-center h-96">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-background">
        <Navbar />
        <div className="container py-16 text-center">
          <h1 className="text-2xl font-bold">Product Not Found</h1>
          <Link to="/shop">
            <Button className="mt-4">Back to Shop</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <div className="container py-8">
        {/* Breadcrumb */}
        <Link to="/shop" className="inline-flex items-center gap-2 text-muted-foreground hover:text-primary mb-6">
          <ChevronLeft className="h-4 w-4" />
          Back to Shop
        </Link>

        <div className="grid lg:grid-cols-2 gap-8">
          {/* Product Image */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="relative"
          >
            <div className="aspect-square rounded-2xl overflow-hidden glass-card">
              <img
                src={product.imageUrl || '/placeholder.svg'}
                alt={product.name}
                className="w-full h-full object-cover"
              />
            </div>
          </motion.div>

          {/* Product Info */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            className="space-y-6"
          >
            <div>
              <p className="text-primary text-sm font-medium mb-2">{product.shop?.name}</p>
              <h1 className="text-3xl font-display font-bold text-foreground mb-2">
                {product.name}
              </h1>

              {/* Rating */}
              <div className="flex items-center gap-2">
                <div className="flex items-center">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`h-5 w-5 ${star <= Math.round(averageRating)
                          ? 'fill-yellow-500 text-yellow-500'
                          : 'text-muted-foreground'
                        }`}
                    />
                  ))}
                </div>
                <span className="text-muted-foreground">
                  ({reviews.length} review{reviews.length !== 1 ? 's' : ''})
                </span>
              </div>
            </div>

            <div className="text-4xl font-bold text-primary">
              {formatLKR(product.price)}
            </div>

            <p className="text-muted-foreground leading-relaxed">
              {product.description || 'No description available.'}
            </p>

            {/* Stock Badge */}
            <div className="flex items-center gap-2">
              {product.stock > 0 ? (
                <Badge className="bg-green-500/20 text-green-500 border-green-500/30">
                  <Check className="h-3 w-3 mr-1" />
                  In Stock ({product.stock} available)
                </Badge>
              ) : (
                <Badge variant="destructive">Out of Stock</Badge>
              )}
            </div>

            {/* Vehicle Compatibility */}
            {product.compatibleVehicleModels && product.compatibleVehicleModels.length > 0 && (
              <div className="glass-card rounded-xl p-4 space-y-3">
                <h3 className="font-semibold flex items-center gap-2">
                  <Car className="h-4 w-4 text-primary" />
                  Vehicle Compatibility
                </h3>
                {userVehicle && (() => {
                  const isCompatible = product.compatibleVehicleModels!.some((m) =>
                    m.brandName?.toLowerCase() === userVehicle.brand.toLowerCase() &&
                    m.name?.toLowerCase() === userVehicle.model.toLowerCase()
                  );
                  return isCompatible ? (
                    <Badge className="bg-green-500/20 text-green-500 border-green-500/30">
                      <Check className="h-3 w-3 mr-1" />
                      Fits your {userVehicle.year} {userVehicle.brand} {userVehicle.model}
                    </Badge>
                  ) : (
                    <Badge variant="destructive" className="flex items-center gap-1 w-fit">
                      <AlertCircle className="h-3 w-3" />
                      May not fit your {userVehicle.year} {userVehicle.brand} {userVehicle.model}
                    </Badge>
                  );
                })()}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {product.compatibleVehicleModels!.map((m) => (
                    <Badge key={m.id} variant="outline" className="text-xs">
                      {m.brandName} {m.name}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Features */}
            <div className="grid grid-cols-3 gap-4 py-4 border-y border-border/50">
              <div className="flex flex-col items-center text-center p-3">
                <Package className="h-6 w-6 text-primary mb-2" />
                <span className="text-xs text-muted-foreground">Quality Parts</span>
              </div>
              <div className="flex flex-col items-center text-center p-3">
                <Truck className="h-6 w-6 text-primary mb-2" />
                <span className="text-xs text-muted-foreground">Fast Delivery</span>
              </div>
              <div className="flex flex-col items-center text-center p-3">
                <Shield className="h-6 w-6 text-primary mb-2" />
                <span className="text-xs text-muted-foreground">Warranty</span>
              </div>
            </div>

            {/* Add to Cart */}
            <Button
              size="lg"
              className="w-full"
              onClick={handleAddToCart}
              disabled={product.stock === 0}
            >
              <ShoppingCart className="h-5 w-5 mr-2" />
              Add to Cart
            </Button>

            {/* Specifications */}
            {product.specifications && Object.keys(product.specifications).length > 0 && (
              <div className="glass-card rounded-xl p-4">
                <h3 className="font-semibold mb-3">Specifications</h3>
                <dl className="space-y-2">
                  {Object.entries(product.specifications).map(([key, value]) => (
                    <div key={key} className="flex justify-between text-sm">
                      <dt className="text-muted-foreground">{key}</dt>
                      <dd className="font-medium">{String(value)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </motion.div>
        </div>

        {/* Reviews Section */}
        <div className="mt-16">
          <h2 className="text-2xl font-display font-bold mb-6 flex items-center gap-2">
            <MessageSquare className="h-6 w-6 text-primary" />
            Customer Reviews
          </h2>

          <ReviewSummaryCard
            productId={product.id || product._id || ''}
            reviews={reviews}
          />

          {/* Write Review */}
          {user && (
            <div className="glass-card rounded-xl p-6 mb-8">
              <h3 className="font-semibold mb-4">Write a Review</h3>

              <div className="space-y-4">
                <div>
                  <Label>Rating</Label>
                  <div className="flex items-center gap-1 mt-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setNewRating(star)}
                        className="focus:outline-none"
                      >
                        <Star
                          className={`h-8 w-8 transition-colors ${star <= newRating
                              ? 'fill-yellow-500 text-yellow-500'
                              : 'text-muted-foreground hover:text-yellow-500'
                            }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <Label>Comment</Label>
                  <Textarea
                    placeholder="Share your experience with this product..."
                    className="mt-2"
                    rows={4}
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                  />
                </div>

                <Button onClick={handleSubmitReview} disabled={submittingReview}>
                  {submittingReview ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : null}
                  Submit Review
                </Button>
              </div>
            </div>
          )}

          {/* Reviews List */}
          {reviews.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No reviews yet. Be the first to review this product!
            </div>
          ) : (
            <div className="space-y-4">
              {reviews.map((review) => (
                <motion.div
                  key={review.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="glass-card rounded-xl p-6"
                >
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <p className="font-semibold">{review.user?.fullName || 'Anonymous'}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(review.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {editingReviewId !== review.id && (
                        <div className="flex items-center">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`h-4 w-4 ${star <= review.rating
                                  ? 'fill-yellow-500 text-yellow-500'
                                  : 'text-muted-foreground'
                                }`}
                            />
                          ))}
                        </div>
                      )}
                      {user && String(review.user?.id || review.userId) === String(user.id) && (
                        <>
                          {editingReviewId !== review.id ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2"
                              onClick={() => handleStartEdit(review)}
                            >
                              <Pencil className="h-4 w-4" />
                              <span className="ml-1 hidden sm:inline">Edit</span>
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2"
                              onClick={handleCancelEdit}
                            >
                              <X className="h-4 w-4" />
                              <span className="ml-1 hidden sm:inline">Cancel</span>
                            </Button>
                          )}
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="text-destructive hover:text-destructive h-8 px-2"
                                disabled={deletingReviewId === review.id || editingReviewId === review.id}
                              >
                                {deletingReviewId === review.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Trash2 className="h-4 w-4" />
                                )}
                                <span className="ml-1 hidden sm:inline">Delete</span>
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent className="glass-card">
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete Review?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  This will permanently remove your review for {product.name}.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDeleteReview(review.id)}
                                  className="bg-destructive hover:bg-destructive/90"
                                >
                                  Delete
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </>
                      )}
                    </div>
                  </div>
                  {editingReviewId === review.id ? (
                    <div className="space-y-3 mt-2">
                      <div>
                        <Label>Rating</Label>
                        <div className="flex items-center gap-1 mt-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setEditRating(star)}
                              className="focus:outline-none"
                            >
                              <Star
                                className={`h-7 w-7 transition-colors ${star <= editRating
                                    ? 'fill-yellow-500 text-yellow-500'
                                    : 'text-muted-foreground hover:text-yellow-500'
                                  }`}
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <Label>Comment</Label>
                        <Textarea
                          className="mt-1"
                          rows={3}
                          value={editComment}
                          onChange={(e) => setEditComment(e.target.value)}
                        />
                      </div>
                      <Button
                        size="sm"
                        onClick={() => handleSaveEdit(review.id)}
                        disabled={savingEditId === review.id}
                      >
                        {savingEditId === review.id && (
                          <Loader2 className="h-4 w-4 animate-spin mr-2" />
                        )}
                        Save Changes
                      </Button>
                    </div>
                  ) : (
                    review.comment && (
                      <p className="text-muted-foreground">{review.comment}</p>
                    )
                  )}
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ProductDetail;
