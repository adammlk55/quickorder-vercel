import { LoginExperience } from "@/components/quickorder";

export default function WaiterLoginPage() {
  return <LoginExperience allowed={["WAITER"]} redirectTo="/waiter" title="Waiter login" />;
}
