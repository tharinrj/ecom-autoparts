import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  Search, ShoppingCart, User, Menu, Car, LogOut, Store, Shield, UserCircle, FileText, Heart, GitCompare, Tag, Copy, Check
} from 'lucide-react';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { useStore } from '@/store/useStore';
import { useAuth } from '@/hooks/useAuth';
import { Badge } from '@/components/ui/badge';
import NotificationBell from '@/components/notifications/NotificationBell';
import { api, ApiCoupon } from '@/lib/api';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const Navbar: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { cart, userVehicle, compareItems, wishlistIds } = useStore();
  const { user, profile, role, signOut, loading } = useAuth();
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const [searchQuery, setSearchQuery] = useState('');
  const [couponPopupOpen, setCouponPopupOpen] = useState(false);
  const [couponPopupLoading, setCouponPopupLoading] = useState(false);
  const [popupCoupons, setPopupCoupons] = useState<ApiCoupon[]>([]);
  const [copiedCouponCode, setCopiedCouponCode] = useState<string | null>(null);

  const suppressCouponPopup = useMemo(() => {
    const path = location.pathname;
    if (path.startsWith('/admin') || path.startsWith('/superadmin')) return true;
    if (role === 'admin' || role === 'superadmin') return true;
    return false;
  }, [location.pathname, role]);

  const navLinks = [
    { href: '/shop', label: 'Shop' },
    { href: '/categories', label: 'Categories' },
    { href: '/deals', label: 'Deals' },
  ];

  const policyLinks = [
    { href: '/policy/return', label: 'Return Policy' },
    { href: '/policy/shipping', label: 'Shipping Policy' },
    { href: '/policy/cancellation', label: 'Cancellation Policy' },
    { href: '/policy/terms', label: 'Terms & Conditions' },
  ];

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setSearchQuery(params.get('search') ?? '');
  }, [location.pathname, location.search]);

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const nextParams = new URLSearchParams();
    const trimmedSearch = searchQuery.trim();

    // Keep active category filter when searching from the shop page.
    if (location.pathname === '/shop') {
      const currentParams = new URLSearchParams(location.search);
      const category = currentParams.get('category');
      if (category) nextParams.set('category', category);
    }

    if (trimmedSearch) {
      nextParams.set('search', trimmedSearch);
    }

    const queryString = nextParams.toString();
    navigate(`/shop${queryString ? `?${queryString}` : ''}`);
  };

  const formatCouponDiscount = (coupon: ApiCoupon) => {
    if (coupon.discountType === 'percentage') {
      return `${coupon.discountValue}% OFF`;
    }
    return `${coupon.discountValue} LKR OFF`;
  };

  const handleCouponPopupDismiss = () => {
    setCouponPopupOpen(false);
    try {
      sessionStorage.setItem('coupon-popup-opened-this-session', '1');
    } catch {
      // Ignore sessionStorage failures.
    }

    if (!popupCoupons.length) return;

    try {
      const signature = popupCoupons.map((coupon) => coupon.code).join('|');
      localStorage.setItem('coupon-popup-seen-signature', signature);
    } catch {
      // Ignore localStorage failures in private mode / restricted contexts.
    }
  };

  const handleCopyCoupon = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCouponCode(code);
      window.setTimeout(() => setCopiedCouponCode(null), 1500);
    } catch {
      // Clipboard can fail on some browser contexts.
    }
  };

  useEffect(() => {
    if (suppressCouponPopup) return;
    if (location.pathname !== '/') return;

    let cancelled = false;

    const loadCoupons = async () => {
      try {
        const openedThisSession = sessionStorage.getItem('coupon-popup-opened-this-session');
        if (openedThisSession === '1') return;
      } catch {
        // Ignore sessionStorage failures.
      }

      setCouponPopupLoading(true);
      try {
        const coupons = await api.getPublicActiveCoupons(3);
        if (cancelled || !coupons.length) return;

        const signature = coupons.map((coupon) => coupon.code).join('|');
        let shouldShow = true;

        try {
          const seenSignature = localStorage.getItem('coupon-popup-seen-signature');
          if (seenSignature && seenSignature === signature) {
            shouldShow = false;
          }
        } catch {
          // Ignore parse/localStorage errors.
        }

        if (!shouldShow) return;

        setPopupCoupons(coupons);
        setCouponPopupOpen(true);
      } catch {
        // Non-blocking UX enhancement; ignore failures.
      } finally {
        if (!cancelled) {
          setCouponPopupLoading(false);
        }
      }
    };

    void loadCoupons();

    return () => {
      cancelled = true;
    };
  }, [location.pathname, suppressCouponPopup]);

  return (
    <motion.header
      initial={{ y: -100 }}
      animate={{ y: 0 }}
      className="sticky top-0 z-50 w-full border-b border-border/50 glass-card"
    >
      <div className="container flex h-16 items-center justify-between gap-4">
        {/* Logo */}
        <Link to="/" className="flex items-center gap-2">
          <div className="relative">
            <div className="absolute inset-0 bg-primary/30 blur-xl rounded-full" />
            <Car className="relative h-8 w-8 text-primary" />
          </div>
          <span className="font-display text-xl font-bold tracking-wider text-foreground">
            AUTO<span className="text-primary">MATRIX</span>
          </span>
        </Link>

        {/* Desktop Navigation */}
        <nav className="hidden md:flex items-center gap-6">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              to={link.href}
              className={`text-sm font-medium transition-colors ${location.pathname === link.href ? 'text-primary' : 'text-muted-foreground hover:text-black dark:hover:text-black font-semibold'}`}
            >
              {link.label}
            </Link>
          ))}
          
          {/* Policies Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="text-sm font-medium text-muted-foreground hover:text-black dark:hover:text-black hover:font-semibold transition-all">
                <FileText className="h-4 w-4 mr-1" />
                Policies
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="glass-card border-border/50 w-48">
              {policyLinks.map((link) => (
                <DropdownMenuItem key={link.href} asChild>
                  <Link to={link.href} className="w-full">
                    {link.label}
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        {/* Search Bar */}
        <div className="hidden lg:flex flex-1 max-w-md">
          <form className="relative w-full" onSubmit={handleSearchSubmit}>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search parts..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 pr-24 bg-secondary/50 border-border/50 focus:border-primary"
            />
            <div className="absolute right-1 top-1/2 -translate-y-1/2 z-10">
              <Button
                type="submit"
                size="sm"
                className="neon-button h-8 px-3"
                aria-label="Search"
              >
                Search
              </Button>
            </div>
          </form>
        </div>

        {/* Vehicle Badge */}
        {user && userVehicle && (
          <Link to="/my-vehicle">
            <Badge variant="outline" className="hidden md:flex items-center gap-2 border-primary/50 text-primary">
              <Car className="h-3 w-3" />
              {userVehicle.year} {userVehicle.brand} {userVehicle.model}
            </Badge>
          </Link>
        )}

        {/* Actions */}
        <div className="flex items-center gap-2">
          {/* Theme Toggle */}
          <ThemeToggle />

          {/* Notifications */}
          {user && <NotificationBell />}

          {/* Wishlist */}
          {user && (
            <Link to="/wishlist">
              <Button variant="ghost" size="icon" className="relative">
                <Heart className={`h-5 w-5 ${wishlistIds.length > 0 ? 'fill-red-500 text-red-500' : ''}`} />
                {wishlistIds.length > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-red-500 text-white text-xs flex items-center justify-center font-bold">
                    {wishlistIds.length > 9 ? '9+' : wishlistIds.length}
                  </span>
                )}
              </Button>
            </Link>
          )}

          {/* Compare */}
          {compareItems.length > 0 && (
            <Link to="/compare">
              <Button variant="ghost" size="icon" className="relative">
                <GitCompare className="h-5 w-5 text-primary" />
                <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center font-bold">
                  {compareItems.length}
                </span>
              </Button>
            </Link>
          )}

          {/* Cart */}
          <Link to="/cart">
            <Button variant="ghost" size="icon" className="relative">
              <ShoppingCart className="h-5 w-5" />
              {cartCount > 0 && (
                <motion.span
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center font-bold"
                >
                  {cartCount}
                </motion.span>
              )}
            </Button>
          </Link>

          {/* User Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon">
                <User className="h-5 w-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 glass-card border-border/50">
              {loading ? (
                <div className="px-2 py-4 text-center text-muted-foreground text-sm">
                  Loading...
                </div>
              ) : user ? (
                <>
                  <div className="px-2 py-1.5">
                    <p className="text-sm font-medium">{profile?.full_name || user.email}</p>
                    <p className="text-xs text-muted-foreground">{user.email}</p>
                    {role && (
                      <Badge variant="outline" className="mt-1 text-xs capitalize">
                        {role}
                      </Badge>
                    )}
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to="/profile">My Profile</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/my-vehicle">My Vehicles</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/orders">My Orders</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/wallet">My Wallet</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/wishlist">My Wishlist</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/returns">Returns & Refunds</Link>
                  </DropdownMenuItem>
                  {role === 'admin' && (
                    <DropdownMenuItem asChild>
                      <Link to="/admin">Admin Dashboard</Link>
                    </DropdownMenuItem>
                  )}
                  {role === 'superadmin' && (
                    <DropdownMenuItem asChild>
                      <Link to="/superadmin">Super Admin</Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleSignOut} className="text-destructive">
                    <LogOut className="h-4 w-4 mr-2" />
                    Sign Out
                  </DropdownMenuItem>
                </>
              ) : (
                <>
                  <DropdownMenuItem asChild>
                    <Link to="/auth/customer" className="flex items-center gap-2">
                      <UserCircle className="h-4 w-4" />
                      Customer Login
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/auth/seller" className="flex items-center gap-2">
                      <Store className="h-4 w-4" />
                      Seller Portal
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {/* <DropdownMenuItem asChild>
                    <Link to="/auth/admin" className="flex items-center gap-2 text-muted-foreground">
                      <Shield className="h-4 w-4" />
                      Admin Portal
                    </Link>
                  </DropdownMenuItem> */}
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Mobile Menu */}
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="glass-card border-border/50">
              <nav className="flex flex-col gap-4 mt-8">
                {navLinks.map((link) => (
                  <Link
                    key={link.href}
                    to={link.href}
                    className="text-lg font-medium transition-all hover:text-black dark:hover:text-black hover:font-bold"
                  >
                    {link.label}
                  </Link>
                ))}
                
                {/* Mobile Policies Section */}
                <DropdownMenuSeparator />
                <div className="text-lg font-medium text-primary flex items-center gap-2 mb-2">
                  <FileText className="h-5 w-5" />
                  Policies
                </div>
                {policyLinks.map((link) => (
                  <Link
                    key={link.href}
                    to={link.href}
                    className="text-sm text-muted-foreground hover:text-black dark:hover:text-black hover:font-semibold transition-all pl-7"
                  >
                    {link.label}
                  </Link>
                ))}
                
                <DropdownMenuSeparator />
                {user ? (
                  <>
                    <Link to="/orders" className="text-lg font-medium transition-all hover:text-black dark:hover:text-black hover:font-bold">
                      My Orders
                    </Link>
                    <Link to="/wallet" className="text-lg font-medium transition-all hover:text-black dark:hover:text-black hover:font-bold">
                      My Wallet
                    </Link>
                    <Link to="/wishlist" className="text-lg font-medium transition-all hover:text-black dark:hover:text-black hover:font-bold">
                      My Wishlist {wishlistIds.length > 0 && `(${wishlistIds.length})`}
                    </Link>
                    <Link to="/compare" className="text-lg font-medium transition-all hover:text-black dark:hover:text-black hover:font-bold">
                      Compare {compareItems.length > 0 && `(${compareItems.length})`}
                    </Link>
                    <Link to="/returns" className="text-lg font-medium transition-all hover:text-black dark:hover:text-black hover:font-bold">
                      Returns & Refunds
                    </Link>
                    {role === 'admin' && (
                      <Link to="/admin" className="text-lg font-medium transition-colors hover:text-primary">
                        Admin Dashboard
                      </Link>
                    )}
                    {role === 'superadmin' && (
                      <Link to="/superadmin" className="text-lg font-medium transition-colors hover:text-primary">
                        Super Admin
                      </Link>
                    )}
                    <button
                      onClick={handleSignOut}
                      className="text-lg font-medium text-destructive text-left"
                    >
                      Sign Out
                    </button>
                  </>
                ) : (
                  <>
                    <Link to="/auth/customer" className="text-lg font-medium transition-colors hover:text-primary flex items-center gap-2">
                      <UserCircle className="h-5 w-5" />
                      Customer Login
                    </Link>
                    <Link to="/auth/seller" className="text-lg font-medium transition-colors hover:text-primary flex items-center gap-2">
                      <Store className="h-5 w-5" />
                      Seller Portal
                    </Link>
                    {/* <Link to="/auth/admin" className="text-lg font-medium transition-colors hover:text-primary text-muted-foreground flex items-center gap-2">
                      <Shield className="h-5 w-5" />
                      Admin Portal
                    </Link> */}
                  </>
                )}
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>

      <Dialog
        open={couponPopupOpen}
        onOpenChange={(open) => {
          if (open) {
            setCouponPopupOpen(true);
            return;
          }
          handleCouponPopupDismiss();
        }}
      >
        <DialogContent className="sm:max-w-md glass-card border-border/60">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tag className="h-5 w-5 text-primary" />
              New Coupon Offers
            </DialogTitle>
            <DialogDescription>
              Admin added new active coupons. Copy a code now and apply it at checkout.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {couponPopupLoading ? (
              <p className="text-sm text-muted-foreground">Loading coupons...</p>
            ) : (
              popupCoupons.map((coupon) => (
                <div key={coupon.id} className="rounded-lg border border-border/60 bg-secondary/30 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-mono font-semibold text-primary">{coupon.code}</p>
                      <p className="text-xs text-muted-foreground">{coupon.description || 'Limited-time coupon'}</p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => handleCopyCoupon(coupon.code)}>
                      {copiedCouponCode === coupon.code ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedCouponCode === coupon.code ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-green-600">{formatCouponDiscount(coupon)}</span>
                    {(coupon.minimumOrderAmount || 0) > 0 && (
                      <span className="text-muted-foreground">Min {coupon.minimumOrderAmount} LKR</span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <DialogFooter className="sm:justify-between">
            <Button variant="ghost" onClick={handleCouponPopupDismiss}>
              Dismiss
            </Button>
            <Button asChild onClick={handleCouponPopupDismiss}>
              <Link to="/deals">View Deals</Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.header>
  );
};

export default Navbar;
