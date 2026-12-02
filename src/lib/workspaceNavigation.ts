import { Bike, Compass, Clock3, LayoutDashboard, ListChecks, MessageSquare, Package, Settings2, ShieldCheck, ShoppingBag, UserRound, Users } from "lucide-react";
import type { ElementType } from "react";
import type { Role } from "../types";

export type WorkspaceSection = { id: string; label: string; title: string; icon: ElementType };
const navigation: Record<Role, { label: string; sections: WorkspaceSection[] }> = {
  customer: { label: "Student workspace", sections: [
    { id: "marketplace", label: "Browse", title: "Campus marketplace", icon: Compass },
    { id: "orders", label: "My orders", title: "My orders", icon: Package },
    { id: "profile", label: "Profile", title: "Your profile", icon: UserRound },
  ] },
  store: { label: "Entrepreneur workspace", sections: [
    { id: "orders", label: "Orders", title: "Shop orders", icon: ListChecks },
    { id: "products", label: "Products", title: "Product catalog", icon: ShoppingBag },
    { id: "settings", label: "Shop settings", title: "Shop settings", icon: Settings2 },
  ] },
  courier: { label: "Courier workspace", sections: [
    { id: "jobs", label: "Find jobs", title: "Available jobs", icon: Bike },
    { id: "deliveries", label: "My deliveries", title: "My deliveries", icon: Package },
    { id: "history", label: "History", title: "Delivery history", icon: Clock3 },
  ] },
  admin: { label: "Admin workspace", sections: [
    { id: "overview", label: "Overview", title: "Campus overview", icon: LayoutDashboard },
    { id: "orders", label: "Orders", title: "All orders", icon: Package },
    { id: "approvals", label: "Approvals", title: "Seller and courier approvals", icon: ShieldCheck },
    { id: "reports", label: "Issues", title: "Reported issues", icon: MessageSquare },
    { id: "people", label: "People", title: "Campus accounts", icon: Users },
  ] },
};

export function getWorkspaceNavigation(role: Role) { return navigation[role]; }
export function resolveWorkspaceSection(role: Role, section: string) {
  return navigation[role].sections.some((item) => item.id === section) ? section : navigation[role].sections[0].id;
}
