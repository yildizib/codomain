"use client";

import { useParams } from "next/navigation";
import { AdminPage } from "../../admin-page";
import { CustomerPage } from "../../customer-page";

export default function AdminCustomerPage() {
  const { accountId } = useParams<{ accountId: string }>();
  return (
    <AdminPage section="customers">
      <CustomerPage accountId={accountId} />
    </AdminPage>
  );
}
