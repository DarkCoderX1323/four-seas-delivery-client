import React from "react";
import { RoleWorkspaceLayout } from "./RoleWorkspaceLayout";

interface AdminLayoutProps {
  searchTerm?: string;
  onSearchChange?: (value: string) => void;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({ searchTerm, onSearchChange }) => (
  <RoleWorkspaceLayout
    allowedRole="ADMINISTRADOR"
    searchTerm={searchTerm}
    onSearchChange={onSearchChange}
  />
);
