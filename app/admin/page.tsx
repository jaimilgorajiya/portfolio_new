import Dashboard from "./Dashboard";
import "./admin.css";

export const metadata = {title: "Ask J. / Knowledge", robots: { index: false, follow: false }};

export default function Admin() {
  const url = process.env.SUPABASE_URL;
  const auth = url && process.env.SUPABASE_PUBLISHABLE_KEY && process.env.SUPABASE_ADMIN_ID
    ? {url, key: process.env.SUPABASE_PUBLISHABLE_KEY} : null;
  return <Dashboard auth={auth} local={!url && process.env.NODE_ENV === "development"} />;
}
