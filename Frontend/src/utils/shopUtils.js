export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

export const imageUrl = (path) => {
  if (!path) return "";
  // Cloudinary and other absolute image URLs should be used as stored.
  if (/^(https?:)?\/\//i.test(path) || path.startsWith("data:")) return path;
  return `${API_URL}${path.startsWith("/") ? "" : "/"}${path}`;
};

// Percent off, rounded. 0 when there is no discount.
export const percentOff = (price, discountPrice) =>
  price > 0 && discountPrice > 0 && discountPrice < price
    ? Math.round((1 - discountPrice / price) * 100)
    : 0;
