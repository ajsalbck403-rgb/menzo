import "../pages/Login/Login.css";
import "../pages/Auth/Auth.css";

export default function AuthLayout({ heroTitle, heroText, children }) {
  return (
    <main className="login">
      <section className="login__hero" aria-hidden="true">
        <span className="login__hero-logo">MENZO</span>
        <div className="login__hero-copy">
          <h2>{heroTitle}</h2>
          <p>{heroText}</p>
        </div>
      </section>

      <section className="login__panel">
        <div className="login__form">{children}</div>
      </section>
    </main>
  );
}

export function AuthFooter() {
  return (
    <footer className="auth__footer">
      <span>© {new Date().getFullYear()} MENZO Atelier. All rights reserved.</span>
    </footer>
  );
}
