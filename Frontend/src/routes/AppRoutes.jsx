import { Navigate, Route, Routes } from "react-router";
import GuestOnly from "../components/GuestOnly";
import Home from "../pages/Home/Home";
import Login from "../pages/Login/Login";
import Register from "../pages/Auth/Register";
import VerifyOtp from "../pages/Auth/VerifyOtp";
import ForgotPassword from "../pages/Auth/ForgotPassword";
import ResetPassword from "../pages/Auth/ResetPassword";
import GoogleConfirm from "../pages/Auth/GoogleConfirm";
import ProductListing from "../pages/Shop/ProductListing";
import ProductDetail from "../pages/Shop/ProductDetail";
import WishlistPage from "../pages/Shop/WishlistPage";
import { WishlistProvider } from "../context/WishlistContext";
import { CartProvider } from "../context/CartContext";
import CartPage from "../pages/Shop/CartPage";
import CheckoutPage from "../pages/Shop/CheckoutPage";
import Profile from "../pages/Account/Profile";
import Wallet from "../pages/Account/Wallet";
import EditProfile from "../pages/Account/EditProfile";
import AddressBook from "../pages/Account/AddressBook";
import AdminLogin from "../pages/Admin/AdminLogin";
import AdminDashboard from "../pages/Admin/AdminDashboard";
import AdminCustomers from "../pages/Admin/AdminCustomers";
import AdminCategories from "../pages/Admin/AdminCategories";
import AdminProducts from "../pages/Admin/AdminProducts";
import AdminProductForm from "../pages/Admin/AdminProductForm";
import { Orders, OrderDetail } from "../pages/Account/Orders";
import AdminOrders from "../pages/Admin/AdminOrders";
import AdminInventory from "../pages/Admin/AdminInventory";
import AdminInventoryHistory from "../pages/Admin/AdminInventoryHistory";
import AdminOrderDetail from "../pages/Admin/AdminOrderDetail";
import AdminCoupons from "../pages/Admin/AdminCoupons";
import AdminReviews from "../pages/Admin/AdminReviews";

function App() {
  return (
    <WishlistProvider>
    <CartProvider>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
      <Route path="/verify-otp" element={<VerifyOtp />} />
      <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
      <Route path="/continue-google" element={<GoogleConfirm />} />
      <Route path="/forgot-password" element={<GuestOnly><ForgotPassword /></GuestOnly>} />
      <Route path="/reset-password/:token" element={<ResetPassword />} />
      <Route path="/shop" element={<ProductListing />} />
      <Route path="/products/:id" element={<ProductDetail />} />
      <Route path="/wishlist" element={<WishlistPage />} />
      <Route path="/cart" element={<CartPage />} />
      <Route path="/checkout" element={<CheckoutPage />} />
      <Route path="/profile" element={<Profile />} />
      <Route path="/wallet" element={<Wallet />} />
      <Route path="/profile/edit" element={<EditProfile />} />
      <Route path="/addresses" element={<AddressBook />} />
      <Route path="/orders" element={<Orders />} />
      <Route path="/orders/:id" element={<OrderDetail />} />

      <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route path="/admin/products" element={<AdminProducts />} />
      <Route path="/admin/products/new" element={<AdminProductForm />} />
      <Route path="/admin/products/:id/edit" element={<AdminProductForm />} />
      <Route path="/admin/categories" element={<AdminCategories />} />
      <Route path="/admin/categories/deleted" element={<AdminCategories showDeleted />} />
      <Route path="/admin/customers" element={<AdminCustomers />} />
      <Route path="/admin/orders" element={<AdminOrders />} />
      <Route path="/admin/orders/:id" element={<AdminOrderDetail />} />
      <Route path="/admin/returns" element={<AdminOrders returnsOnly />} />
      <Route path="/admin/coupons" element={<AdminCoupons />} />
      <Route path="/admin/reviews" element={<AdminReviews />} />
      <Route path="/admin/inventory" element={<AdminInventory />} />
      <Route path="/admin/inventory/history" element={<AdminInventoryHistory />} />
      <Route path="/admin/dashboard" element={<AdminDashboard />} />
    </Routes>
    </CartProvider>
    </WishlistProvider>
  );
}

export default App;
