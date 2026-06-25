import { LoginExperience } from "@/components/quickorder";

export default function KitchenLoginPage() {
  return <LoginExperience allowed={["KITCHEN"]} redirectTo="/kitchen" title="Kitchen login" />;
}
