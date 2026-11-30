import { Routes, Route, Navigate } from 'react-router-dom';

import LandingPage from './pages/landingpage/landingpage.jsx';
import AuthPage from './pages/authentication/authpage.jsx';
import AdminLayout from './pages/admin/adminlayout.jsx';
import OverviewPage from './pages/admin/overview/overviewpage.jsx';
import BandBookingsPage from './pages/admin/bandbookingpage/bandbooking.jsx';
import CoachSchedulesPage from './pages/admin/schedules/coachSchedules.jsx';
import PaymentsPage from './pages/admin/payments/paymentsPage.jsx';
import AnalyticsPage from './pages/admin/analytics/analyticsPage.jsx';
import CoachesPage from './pages/admin/coaches/coachesPage.jsx';
import PeoplePage from './pages/admin/people/peoplePage.jsx';
import CoachLayout from './pages/coach/coachlayout.jsx';
import CoachDashboard from './pages/coach/dashboard/coachDashboard.jsx';
import CoachSchedule from './pages/coach/schedule/coachSchedule.jsx';
import CoachStudents from './pages/coach/students/coachStudents.jsx';
import CoachBookings from './pages/coach/bookings/coachBookings.jsx';
import CoachPayments from './pages/coach/payments/coachPayments.jsx';
import StudentLayout from './pages/student/studentLayout.jsx';
import StudentDashboard from './pages/student/dashboard/studentDashboard.jsx';
import BookSession from './pages/student/book/bookSession.jsx';
import MyLessons from './pages/student/lessons/myLessons.jsx';
import RescheduleLesson from './pages/student/reschedule/rescheduleLesson.jsx';
import StudentPayments from './pages/student/payments/studentPayments.jsx';
import RatePage from './pages/student/rate/ratePage.jsx';
import ParentLayout from './pages/parent/parentLayout.jsx';
import ParentDashboard from './pages/parent/dashboard/parentDashboard.jsx';
import ParentChildren from './pages/parent/children/parentChildren.jsx';
import ParentBook from './pages/parent/book/parentBook.jsx';
import ParentLessons from './pages/parent/lessons/parentLessons.jsx';
import ParentPayments from './pages/parent/payments/parentPayments.jsx';
import RequireRole from './components/RequireRole.jsx';
import ComingSoon from './components/ComingSoon.jsx';
import SetPassword from './pages/setpassword/setPassword.jsx';
import ForgotPassword from './pages/authentication/forgotPassword.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />

      <Route element={<AuthPage />}>
        <Route path="/login" element={null} />
        <Route path="/signup" element={null} />
      </Route>

      {/* Admin area */}
      <Route path="/admin" element={<RequireRole role="admin"><AdminLayout /></RequireRole>}>
        <Route index element={<Navigate to="overview" replace />} />
        <Route path="overview" element={<OverviewPage />} />
        <Route path="band-bookings" element={<BandBookingsPage />} />
        <Route path="schedules" element={<CoachSchedulesPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="coaches" element={<CoachesPage />} />
        <Route path="people" element={<PeoplePage />} />
      </Route>

      {/* Coach area */}
      <Route path="/coach" element={<RequireRole role="coach"><CoachLayout /></RequireRole>}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<CoachDashboard />} />
        <Route path="schedule" element={<CoachSchedule />} />
        <Route path="students" element={<CoachStudents />} />
        <Route path="bookings" element={<CoachBookings />} />
        <Route path="payments" element={<CoachPayments />} />
      </Route>

      {/* Student area */}
      <Route path="/student" element={<RequireRole role="student"><StudentLayout /></RequireRole>}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<StudentDashboard />} />
        <Route path="book" element={<BookSession />} />
        <Route path="lessons" element={<MyLessons />} />
        <Route path="lessons/:id/reschedule" element={<RescheduleLesson />} />
        <Route path="payments" element={<StudentPayments />} />
        <Route path="rate" element={<RatePage />} />
      </Route>

      <Route path="/parent" element={<RequireRole role="parent"><ParentLayout /></RequireRole>}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<ParentDashboard />} />
        <Route path="children"  element={<ParentChildren />} />
        <Route path="book"      element={<ParentBook />} />
        <Route path="lessons"   element={<ParentLessons />} />
        <Route path="lessons/:id/reschedule" element={<RescheduleLesson audience="parent" />} />
        <Route path="rate"      element={<RatePage audience="parent" />} />
        <Route path="payments"  element={<ParentPayments />} />
      </Route>

      {/* Coach invite — set password before first login */}
      <Route path="/set-password/:token" element={<SetPassword />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}