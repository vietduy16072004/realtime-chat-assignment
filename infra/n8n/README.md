# n8n local

Môi trường này chạy hai container tách biệt:

- `n8n`: ứng dụng workflow automation.
- `n8n-db`: PostgreSQL riêng, chỉ lưu dữ liệu nội bộ của n8n và không expose port 5432 ra máy host.

Database `n8n` trong container hoàn toàn độc lập, không phải database `realtime_chat` và không sử dụng PostgreSQL native trên Windows.

## Yêu cầu

Docker Desktop phải đang chạy trước khi dùng các lệnh bên dưới.

## Khởi động

```powershell
cd C:\Dev\RealtimeChat\infra\n8n
docker compose up -d
```

Xem trạng thái:

```powershell
docker compose ps
```

Xem log n8n:

```powershell
docker compose logs -f n8n
```

Dừng container:

```powershell
docker compose stop
```

Chạy lại container đã dừng:

```powershell
docker compose start
```

Xóa container và network nhưng giữ nguyên dữ liệu trong named volumes:

```powershell
docker compose down
```

> Không chạy `docker compose down -v` nếu chưa muốn xóa toàn bộ workflow, credentials và dữ liệu n8n.

## Truy cập

Port hiện được chọn là `5678`, vì vậy URL là <http://localhost:5678>. URL luôn dựa trên `N8N_HOST_PORT` trong file `.env`; nếu đổi port, hãy dùng `http://localhost:<N8N_HOST_PORT>`.

Trong lần mở đầu tiên, làm theo màn hình thiết lập của n8n để tạo owner account. Hãy dùng thông tin đăng nhập mạnh và lưu trữ an toàn.

## File môi trường

- `.env` chứa secret local, được Git ignore và không được commit.
- `.env.example` chỉ là file mẫu để commit; không chứa secret thật.
