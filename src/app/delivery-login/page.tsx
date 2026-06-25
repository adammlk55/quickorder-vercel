import { LoginExperience } from "@/components/quickorder";

export default function DeliveryLoginPage() {
  return <LoginExperience allowed={["DELIVERY"]} redirectTo="/delivery" title="Delivery login" />;
}
