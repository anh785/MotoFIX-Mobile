# MotoFIX Mobile — Maestro E2E

Chạy trên Android Emulator với Development Build đã cài và dự án đang mở qua Metro. Giữ Backend dev/test ở `http://localhost:8080`, API Android ở `http://10.0.2.2:8080/api` và kiểm tra emulator xuất hiện khi chạy `adb devices`.

Trên Windows, dùng gói ZIP Maestro CLI từ GitHub Releases, giải nén và chạy `bin\maestro.bat` với Java 17+ và Android SDK platform-tools. Có thể gọi đường dẫn đầy đủ của CLI từ PowerShell. WSL là phương án dự phòng. [Hướng dẫn cài đặt chính thức](https://docs.maestro.dev/maestro-cli/how-to-install-maestro-cli)

Đặt `MAESTRO_CUSTOMER_EMAIL`, `MAESTRO_PROVIDER_EMAIL`, `MAESTRO_ADMIN_EMAIL`, `MAESTRO_TEST_PASSWORD` trong môi trường của phiên chạy. Suite này dùng các tài khoản fixture có cùng mật khẩu. Khi mở app với một phiên đã lưu, helper đăng xuất qua UI trước khi đăng nhập lại. Tài khoản đang mở cũng cần ở trạng thái cho phép đăng xuất. Các flow dùng cùng một emulator và chạy tuần tự vì dùng chung dữ liệu của app.

| Flow | Trạng thái đầu vào | Kết quả kiểm tra |
| --- | --- | --- |
| 01 Login & Home | Customer có tài khoản hoạt động | Hiển thị Customer Home sau đăng nhập. |
| 02 Rescue Validation | Customer có tài khoản hoạt động và không có đơn mở, emulator đáp ứng GPS | Chặn tiếp tục khi thiếu vị trí. Cấp mẫu GPS, qua bước 2 và kiểm tra lỗi thiếu mô tả. |
| 03 Bookings & Account | Customer có tài khoản hoạt động | Mở danh sách đơn, chuyển sang tab lịch sử và truy cập Tài khoản. |
| 04 Provider Workspace | Provider đã duyệt, vai đang là Provider | Hiện công tắc nhận đơn, chuyển sang Doanh thu rồi trở về Trang chủ. |
| 05 Admin Dashboard | Tài khoản có vai Admin | Hiện tổng quan, mở trang Xét duyệt hồ sơ thợ. |
| 06 Logout & Role Switch | Provider hai vai, hiện ở vai Provider, offline và không có đơn mở | Chuyển Provider → Customer → Provider, xác nhận logout, khởi động lại và kiểm tra màn login. |

Chạy từ thư mục Mobile sau khi đặt biến môi trường

```powershell
maestro --device emulator-5554 test .maestro
maestro --device emulator-5554 test .maestro/06-logout-role-switch.yaml
```

`config.yaml` chọn sáu flow bắt đầu bằng số. `subflows/` chứa các bước đăng nhập và đăng xuất dùng lại. Dùng `--test-output-dir` và `--format junit --output <đường-dẫn>` khi cần lưu bằng chứng. Kiểm tra log và ảnh trước khi chia sẻ vì artifact khi nhập thông tin có thể chứa dữ liệu tài khoản.
