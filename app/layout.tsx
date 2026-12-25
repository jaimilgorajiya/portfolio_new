import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/dm-sans/latin-500.css";
import "lenis/dist/lenis.css";
import "./style.css";
export const metadata = {
  verification: { google: "OOwos9UhPNnl_pGwbvawZSCBkUjDyyRaPu6HusQNd0M" },
  title: "Jaimil Gorajiya — Full Stack Developer",
  description: "Jaimil Gorajiya, a full-stack developer in Ahmedabad building backend systems, web and mobile apps, and developer tools.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
