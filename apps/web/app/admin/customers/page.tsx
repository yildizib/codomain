"use client";

import { AdminPage } from "../admin-page";
import { CustomerList } from "../customers";

export default function AdminCustomersPage() {
  return (
    <AdminPage section="customers">
      <CustomerList />
    </AdminPage>
  );
}
