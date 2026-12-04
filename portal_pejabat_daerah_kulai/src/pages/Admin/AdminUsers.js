import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Card, SectionHeader, Avatar, Btn, IconBtn,
  SearchBar, Badge, MetricCard, DataTable,
} from '../../components/Admin/AdminUI';
import PasswordInput from '../../components/Common/PasswordInput';
import PasswordStrength, { isStrongPassword } from '../../components/Common/PasswordStrength';

const ROLE_BADGE = {
  'Super Admin': 'info',
  'Admin': 'success',
  'Staff': 'warning',
  'User': 'gray',
};

const API = 'http://127.0.0.1:8000/api/admin/users';
const EMPTY_USER = { name: '', email: '', phone_number: '', password: '', role: 'user' };

const labelStyle = { display: 'block', marginBottom: 6, fontSize: 13, fontWeight: 500 };
const inputStyle = { width: '100%', padding: '10px 12px', border: '1px solid #d9d7cf', borderRadius: 8 };

function AdminUsers() {

  // ================= STATE =================
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [openDropdown, setOpenDropdown] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newUser, setNewUser] = useState(EMPTY_USER);
  const [metrics, setMetrics] = useState({ activeCount: 0, adminCount: 0, unverifiedCount: 0 });

  const authHeader = () => ({
    headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` },
  });

  const menuItemStyle = {
    padding: '8px 10px',
    fontSize: 12,
    cursor: 'pointer',
    borderRadius: 6,
  };

  // ================= FETCH USERS =================
  const fetchUsers = async () => {
    try {
      const res = await axios.get(API, authHeader());
      setUsers(res.data);

      const activeCount = res.data.filter(u => u.status === 'Active').length;
      const adminCount = res.data.filter(u => u.role === 'admin').length;
      const unverifiedCount = res.data.filter(u => u.status !== 'Active').length;
      setMetrics({ activeCount, adminCount, unverifiedCount });
    } catch (error) {
      console.error('Failed to fetch users:', error.response?.status, error.response?.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  // ================= CLOSE DROPDOWN ON OUTSIDE CLICK =================
  useEffect(() => {
    const close = () => setOpenDropdown(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  // ================= ADD USER =================
  const handleAddUser = async () => {
    if (!isStrongPassword(newUser.password)) {
      alert('Password does not meet all the requirements');
      return;
    }
    try {
      await axios.post(API, newUser, authHeader());
      setShowAddModal(false);
      setNewUser(EMPTY_USER);
      await fetchUsers();
      alert('User added successfully');
    } catch (error) {
      console.error(error.response?.data);
      alert(error.response?.data?.message || 'Failed to add user');
    }
  };

  // ================= EDIT USER =================
  const handleEditUser = (user) => {
    setSelectedUser({ ...user });
    setShowEditModal(true);
    setOpenDropdown(null);
  };

  // ================= DELETE USER =================
  const handleDeleteUser = async (userId) => {
    if (!window.confirm('Delete this user? This cannot be undone.')) return;
    try {
      await axios.delete(`${API}/${userId}`, authHeader());
      setOpenDropdown(null);
      await fetchUsers();
      alert('User deleted successfully');
    } catch (error) {
      console.error(error);
      alert(error.response?.data?.message || 'Failed to delete user');
    }
  };

  // ================= SAVE USER =================
  const handleSaveUser = async () => {
    try {
      await axios.put(
        `${API}/${selectedUser.id}`,
        {
          name: selectedUser.name,
          email: selectedUser.email,
          role: selectedUser.role,
        },
        authHeader()
      );
      setShowEditModal(false);
      await fetchUsers();
      alert('User updated successfully');
    } catch (error) {
      console.error(error);
      alert(error.response?.data?.message || 'Failed to update user');
    }
  };

    // ================= EXPORT PDF =================
  const handleExportPDF = () => {
    const rows = filtered; // exports what's currently shown (respects search)
    if (rows.length === 0) {
      alert('No users to export');
      return;
    }

    const doc = new jsPDF({ orientation: 'landscape' });
    const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
    const now = new Date().toLocaleString('en-MY');

    // Header
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('Pejabat Daerah Kulai', 14, 16);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'normal');
    doc.text('User List Report', 14, 23);
    doc.setFontSize(9);
    doc.setTextColor(110);
    doc.text(`Generated: ${now}   |   By: ${currentUser.name || '-'}   |   Total users: ${rows.length}`, 14, 29);
    if (search) doc.text(`Filter: "${search}"`, 14, 34);
    doc.setTextColor(0);

    // Table
    autoTable(doc, {
      startY: search ? 38 : 34,
      head: [['No.', 'Name', 'Email', 'Phone Number', 'Role', 'Registered', 'Status']],
      body: rows.map((u, i) => [
        i + 1,
        u.name || '-',
        u.email || '-',
        u.phone_number || '-',
        u.role ? u.role.charAt(0).toUpperCase() + u.role.slice(1) : '-',
        u.registered || '-',
        u.status || 'Inactive',
      ]),
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [26, 79, 160], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 247, 244] },
      columnStyles: { 0: { cellWidth: 12, halign: 'center' } },
      didDrawPage: () => {
        const pageCount = doc.internal.getNumberOfPages();
        const pageSize = doc.internal.pageSize;
        doc.setFontSize(8);
        doc.setTextColor(150);
        doc.text(
          `Page ${doc.internal.getCurrentPageInfo().pageNumber} of ${pageCount}`,
          pageSize.getWidth() - 30,
          pageSize.getHeight() - 8
        );
        doc.text('Confidential - for internal use only', 14, pageSize.getHeight() - 8);
      },
    });

    const date = new Date().toISOString().slice(0, 10);
    doc.save(`user-list-${date}.pdf`);
  };

  // ================= FILTER =================
  const filtered = users.filter((u) =>
    u.name?.toLowerCase().includes(search.toLowerCase()) ||
    u.email?.toLowerCase().includes(search.toLowerCase()) ||
    u.role?.toLowerCase().includes(search.toLowerCase())
  );

  // ================= TABLE =================
  const columns = [
    {
      key: 'name',
      label: 'User',
      render: (v, row) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Avatar
            initials={
              row.name
                ? row.name.split(' ').map(word => word[0]).join('').toUpperCase()
                : 'U'
            }
            size={30}
          />
          <div>
            <div style={{ fontSize: 12, fontWeight: 600 }}>{v}</div>
            <div style={{ fontSize: 10, color: '#aaa89e' }}>ID: {row.id}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'email',
      label: 'Email',
      render: (v) => <span style={{ color: '#555450' }}>{v || '—'}</span>,
    },
    {
      key: 'role',
      label: 'Role',
      render: (v) => {
        if (!v) return <Badge variant="gray">Unknown</Badge>;
        const formatted = v.charAt(0).toUpperCase() + v.slice(1);
        return <Badge variant={ROLE_BADGE[formatted] || 'gray'}>{formatted}</Badge>;
      },
    },
    {
      key: 'registered',
      label: 'Registered',
      render: (v) => <span style={{ color: '#888780' }}>{v || '—'}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      render: (v) => (
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: v === 'Active' ? '#639922' : '#e24b4a' }} />
          {v || 'Inactive'}
        </span>
      ),
    },
    {
      key: '_actions',
      label: 'Actions',
      render: (_, row) => {
        const isOpen = openDropdown === row.id;
        return (
          <div style={{ position: 'relative' }}>
            <IconBtn
              onClick={(e) => {
                e.stopPropagation();
                setOpenDropdown(isOpen ? null : row.id);
              }}
            >
              ⋮
            </IconBtn>

            {isOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: 'absolute', top: 28, right: 0,
                  background: '#fff', border: '1px solid #eee', borderRadius: 8,
                  boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                  zIndex: 10, minWidth: 150, padding: 6,
                }}
              >
                <div style={menuItemStyle} onClick={() => handleEditUser(row)}>✏️ Edit</div>
                <div style={menuItemStyle} onClick={() => handleDeleteUser(row.id)}>🗑 Delete</div>
              </div>
            )}
          </div>
        );
      },
    },
  ];

  // ================= LOADING =================
  if (loading) {
    return <div style={{ padding: 20 }}>Loading users...</div>;
  }

  // ================= UI =================
  return (
    <div>

      {/* METRICS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
        <MetricCard label="Total Users" value={users.length} />
        <MetricCard label="Active (Verified)" value={metrics.activeCount} />
        <MetricCard label="Administrators" value={metrics.adminCount} />
        <MetricCard label="Unverified" value={metrics.unverifiedCount} />
      </div>

      <Card>
        <SectionHeader
          title="All users"
          right={
            <>
              <Btn small onClick={handleExportPDF}>
                Export
              </Btn>
              <Btn small primary onClick={() => setShowAddModal(true)}>
                + Add User
              </Btn>
            </>
          }
        />

        <SearchBar
          placeholder="Search by name, email or role..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <DataTable columns={columns} rows={filtered} />

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, fontSize: 11, color: '#888780' }}>
          <span>Showing {filtered.length} of {users.length} users</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn small>← Prev</Btn>
            <Btn small primary>Next →</Btn>
          </div>
        </div>
      </Card>

      {/* ================= EDIT MODAL ================= */}
      {showEditModal && selectedUser && (
        <div style={{
          position: 'fixed', inset: 0,
          background: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(3px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999,
        }}>
          <div style={{
            background: '#fff', width: 500, maxWidth: '90%', borderRadius: 16, padding: 24,
            boxShadow: '0 20px 40px rgba(0,0,0,0.15)', border: '1px solid #eceae4',
          }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, paddingBottom: 12, borderBottom: '1px solid #eceae4' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: '#1a1a1a' }}>Edit User</h3>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: '#888780' }}>Update user information and role</p>
              </div>
              <button onClick={() => setShowEditModal(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 22, color: '#888780' }}>×</button>
            </div>

            {/* User Preview */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20, padding: 12, background: '#f8f7f4', borderRadius: 10 }}>
              <div style={{ width: 44, height: 44, borderRadius: '50%', background: '#1a4fa0', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600 }}>
                {selectedUser.name?.split(' ').map(word => word[0]).join('').toUpperCase()}
              </div>
              <div>
                <div style={{ fontWeight: 600 }}>{selectedUser.name}</div>
                <div style={{ fontSize: 12, color: '#888780' }}>User ID: {selectedUser.id}</div>
              </div>
            </div>

            {/* Name */}
            <div style={{ marginBottom: 16 }}>
              <label style={labelStyle}>Name</label>
              <input
                type="text"
                value={selectedUser.name || ''}
                onChange={(e) => setSelectedUser({ ...selectedUser, name: e.target.value })}
                style={inputStyle}
              />
            </div>

            {/* Email */}
            <div style={{ marginBottom: 16 }}>
              <label style={labelStyle}>Email</label>
              <input
                type="email"
                value={selectedUser.email || ''}
                onChange={(e) => setSelectedUser({ ...selectedUser, email: e.target.value })}
                style={inputStyle}
              />
            </div>

            {/* Role */}
            <div style={{ marginBottom: 20 }}>
              <label style={labelStyle}>Role</label>
              <select
                value={selectedUser.role || 'user'}
                onChange={(e) => setSelectedUser({ ...selectedUser, role: e.target.value })}
                style={inputStyle}
              >
                <option value="user">User</option>
                <option value="staff">Staff</option>
                <option value="admin">Admin</option>
              </select>
            </div>

            {/* Footer */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24, paddingTop: 16, borderTop: '1px solid #eceae4' }}>
              <button onClick={() => setShowEditModal(false)} style={{ padding: '10px 16px', border: '1px solid #d9d7cf', background: '#fff', borderRadius: 8, cursor: 'pointer' }}>Cancel</button>
              <button onClick={handleSaveUser} style={{ padding: '10px 18px', border: 'none', background: '#1a4fa0', color: '#fff', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>Save Changes</button>
            </div>
          </div>
        </div>
      )}

      {/* ================= ADD MODAL ================= */}
      {showAddModal && (
        <div style={{
          position: 'fixed', inset: 0,
          background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(3px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999,
        }}>
          <div style={{
            background: '#fff', width: 500, maxWidth: '90%', maxHeight: '90vh', overflowY: 'auto',
            borderRadius: 16, padding: 24,
            boxShadow: '0 20px 40px rgba(0,0,0,0.15)', border: '1px solid #eceae4',
          }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, paddingBottom: 12, borderBottom: '1px solid #eceae4' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: '#1a1a1a' }}>Add User</h3>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: '#888780' }}>Create a new user account</p>
              </div>
              <button onClick={() => setShowAddModal(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 22, color: '#888780' }}>×</button>
            </div>

            {/* Fields */}
            {[
              { label: 'Name', key: 'name', type: 'text', placeholder: 'Full name' },
              { label: 'Email', key: 'email', type: 'email', placeholder: 'you@example.com' },
              { label: 'Phone Number', key: 'phone_number', type: 'text', placeholder: '+60123456789' },
            ].map(({ label, key, type, placeholder }) => (
              <div key={key} style={{ marginBottom: 16 }}>
                <label style={labelStyle}>{label}</label>
                <input
                  type={type}
                  value={newUser[key]}
                  placeholder={placeholder}
                  autoComplete="off"
                  onChange={(e) => setNewUser({ ...newUser, [key]: e.target.value })}
                  style={inputStyle}
                />
              </div>
            ))}

            {/* Password */}
            <div style={{ marginBottom: 16 }}>
              <label style={labelStyle}>Password</label>
              <PasswordInput
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                autoComplete="new-password"
                style={{ ...inputStyle, padding: '10px 40px 10px 12px' }}
              />
              <PasswordStrength password={newUser.password} />
            </div>

            {/* Role */}
            <div style={{ marginBottom: 20 }}>
              <label style={labelStyle}>Role</label>
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                style={inputStyle}
              >
                <option value="user">User</option>
                <option value="staff">Staff</option>
                <option value="admin">Admin</option>
              </select>
            </div>

            {/* Footer */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 16, borderTop: '1px solid #eceae4' }}>
              <button onClick={() => setShowAddModal(false)} style={{ padding: '10px 16px', border: '1px solid #d9d7cf', background: '#fff', borderRadius: 8, cursor: 'pointer' }}>Cancel</button>
              <button onClick={handleAddUser} style={{ padding: '10px 18px', border: 'none', background: '#1a4fa0', color: '#fff', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>Add User</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminUsers;