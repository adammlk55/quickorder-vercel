import { LoginExperience } from "@/components/quickorder";

export default function AdminLoginPage() {
  return <LoginExperience allowed={["ADMIN", "MANAGER"]} redirectTo="/admin" title="Administration login" />;
}
