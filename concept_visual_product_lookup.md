# Concept.md — Ứng dụng quét hình sản phẩm để tra giá tạp hóa

## 1. Tên ý tưởng

**Ứng dụng quét hình sản phẩm để tra giá bán cho tiệm tạp hóa**

Tên tạm thời:

- Quét Giá Tạp Hóa
- Nhìn Hàng Biết Giá
- ShopScan AI
- Tạp Hóa AI

## 2. Bối cảnh vấn đề

Tiệm tạp hóa thường gặp tình trạng:

- Chủ tiệm nhớ giá nhưng người thân hoặc nhân viên bán phụ không nhớ.
- Nhiều mặt hàng có giá gần giống nhau, dễ nhầm.
- Khi đông khách, việc hỏi lại giá làm chậm quá trình bán hàng.
- Một số sản phẩm không tiện quét mã vạch vì mã nằm ở mặt sau, bị che, bị mờ hoặc người dùng phải xoay tìm rất mất thời gian.
- Người bán nhỏ lẻ cần một công cụ cực kỳ đơn giản: chỉ cần chụp sản phẩm là biết giá.

## 3. Mục tiêu sản phẩm

Xây dựng một ứng dụng mobile cho phép người dùng:

1. Mở camera trên điện thoại.
2. Chụp hình sản phẩm.
3. AI tự phát hiện và cắt riêng sản phẩm chính trong ảnh.
4. Hệ thống so sánh sản phẩm vừa chụp với kho dữ liệu sản phẩm đã lưu.
5. Nếu tìm thấy sản phẩm giống, hiển thị tên và giá bán.
6. Nếu chưa chắc chắn, hiển thị danh sách sản phẩm gần giống để người dùng chọn.
7. Nếu chưa có sản phẩm trong hệ thống, người dùng tạo sản phẩm mới và nhập giá.
8. Sau mỗi lần người dùng xác nhận đúng sản phẩm, hệ thống học thêm từ ảnh vừa chụp để lần sau nhận diện chính xác hơn.

Câu định vị sản phẩm:

> Chụp món hàng → AI gợi ý sản phẩm → người bán chọn đúng → hiện giá ngay.

## 4. Nguyên tắc thiết kế cốt lõi

### 4.1. Không ưu tiên barcode trong MVP

Ứng dụng không đi theo hướng barcode là chính, vì:

- Người dùng phải tìm đúng mặt có mã vạch.
- Nhiều mã vạch bị mờ, cong, nhăn hoặc dán tem che mất.
- Với người lớn tuổi hoặc người bán phụ, thao tác xoay sản phẩm tìm barcode không tự nhiên.
- Trải nghiệm mong muốn là “nhìn sản phẩm như mắt người”, không phải “tìm mã”.

Tuy nhiên về sau vẫn có thể bổ sung barcode như một tính năng phụ nếu cần.

### 4.2. AI không tự quyết 100%

AI chỉ đóng vai trò:

- phát hiện sản phẩm,
- cắt sản phẩm,
- tạo embedding hình ảnh,
- tìm sản phẩm gần giống,
- gợi ý danh sách kết quả.

Người dùng vẫn là người xác nhận cuối cùng khi độ tin cậy chưa đủ cao.

### 4.3. Human-in-the-loop

Ứng dụng phải có cơ chế con người xác nhận để AI học dần.

Sau mỗi lần người dùng chọn đúng sản phẩm trong danh sách gợi ý:

- ảnh vừa chụp được lưu vào sản phẩm đó,
- embedding của ảnh đó được lưu lại,
- dữ liệu nhận diện của sản phẩm được mở rộng,
- những lần nhận diện sau sẽ chính xác hơn.

Tức là sản phẩm càng được quét nhiều lần, hệ thống càng hiểu rõ sản phẩm đó hơn.

## 5. Đối tượng sử dụng

### 5.1. Chủ tiệm tạp hóa

Nhu cầu:

- Lưu sản phẩm và giá bán.
- Cập nhật giá khi cần.
- Kiểm soát ai được sửa giá.
- Giúp người thân bán phụ không phải hỏi giá liên tục.

### 5.2. Người thân bán phụ / nhân viên

Nhu cầu:

- Mở app.
- Chụp sản phẩm.
- Xem giá.
- Không cần hiểu kỹ hệ thống.
- Không cần nhập liệu phức tạp.

### 5.3. Các tiệm nhỏ khác trong tương lai

Có thể phát triển thành SaaS đơn giản cho nhiều tiệm tạp hóa, quầy hàng, cửa hàng nhỏ.

## 6. Luồng hoạt động tổng thể

```text
Người dùng mở app
↓
Bấm “Chụp sản phẩm”
↓
Camera chụp ảnh sản phẩm
↓
AI phát hiện và cắt sản phẩm chính
↓
Hệ thống tạo image embedding từ ảnh đã crop
↓
Hệ thống tìm kiếm sản phẩm gần giống trong vector database
↓
Trả về top 3 / top 5 sản phẩm giống nhất
↓
Người dùng chọn đúng sản phẩm
↓
App hiển thị giá bán
↓
Hệ thống lưu ảnh vừa chụp vào sản phẩm đã chọn để học lại
```

## 7. Các trường hợp sử dụng chính

### 7.1. Sản phẩm đã tồn tại và AI nhận diện tốt

1. Người dùng chụp ảnh sản phẩm.
2. AI crop sản phẩm.
3. Hệ thống tìm được sản phẩm trùng khớp với độ tin cậy cao.
4. App hiển thị ngay:

```text
Mì Hảo Hảo tôm chua cay gói
Giá bán: 4.000đ
```

5. Người dùng có thể bấm:

```text
Đúng rồi
Sửa giá
Chọn sản phẩm khác
```

Nếu người dùng bấm “Đúng rồi”, hệ thống lưu ảnh vừa chụp làm dữ liệu học thêm.

### 7.2. Sản phẩm đã tồn tại nhưng AI chưa chắc

1. Người dùng chụp ảnh sản phẩm.
2. Hệ thống trả về danh sách gợi ý:

```text
Có phải sản phẩm này không?

1. Mì Hảo Hảo tôm chua cay — 4.000đ
2. Mì Hảo Hảo sa tế hành — 4.000đ
3. Mì Omachi bò hầm — 8.000đ
```

3. Người dùng chọn đúng sản phẩm.
4. App hiển thị giá.
5. Ảnh vừa chụp được lưu vào sản phẩm đã chọn để cải thiện nhận diện sau này.

### 7.3. Sản phẩm chưa có trong hệ thống

1. Người dùng chụp ảnh sản phẩm.
2. AI không tìm được kết quả đủ giống.
3. App vẫn hiển thị các sản phẩm gần giống nhất.
4. Người dùng bấm “Không có sản phẩm đúng”.
5. App mở màn hình tạo sản phẩm mới.
6. Người dùng nhập:

```text
Tên sản phẩm
Giá bán
Loại hàng
Ghi chú nếu có
```

7. Hệ thống lưu:

```text
ảnh sản phẩm
ảnh crop
embedding hình ảnh
thông tin sản phẩm
giá bán
```

8. Lần sau chụp lại sản phẩm này, app có thể nhận diện được.

### 7.4. Người dùng sửa giá

1. Người dùng mở sản phẩm.
2. Bấm “Sửa giá”.
3. Nhập giá mới.
4. Hệ thống cập nhật giá hiện tại.
5. Hệ thống lưu lịch sử giá.

Ví dụ:

```text
Giá cũ: 4.000đ
Giá mới: 4.500đ
Người sửa: Chủ tiệm
Thời gian: 2026-05-21 10:30
```

## 8. Cơ chế xác nhận học lại

### 8.1. Mục tiêu

Giúp hệ thống ngày càng nhận diện chính xác hơn dựa trên hành vi xác nhận của người dùng.

### 8.2. Cách hoạt động

Khi người dùng chụp một sản phẩm và chọn đúng sản phẩm từ danh sách gợi ý, hệ thống sẽ:

1. Lưu ảnh gốc người dùng vừa chụp.
2. Lưu ảnh đã crop sản phẩm.
3. Tạo embedding mới cho ảnh crop.
4. Gắn embedding đó vào sản phẩm mà người dùng đã chọn.
5. Tăng số lượng dữ liệu tham chiếu của sản phẩm.
6. Ghi lại sự kiện xác nhận để phục vụ phân tích sau này.

### 8.3. Ví dụ

Ban đầu sản phẩm “Mì Hảo Hảo tôm chua cay” chỉ có 1 ảnh chuẩn.

Sau 20 lần người dùng chụp ở nhiều góc khác nhau:

- ảnh mặt trước,
- ảnh hơi nghiêng,
- ảnh bị tay cầm,
- ảnh ánh sáng yếu,
- ảnh trên kệ hàng,
- ảnh nằm trên bàn.

Hệ thống có thêm nhiều embedding khác nhau cho cùng một sản phẩm. Khi đó AI sẽ nhận diện ổn định hơn.

### 8.4. Quy tắc lưu học lại

Không nên lưu mọi ảnh một cách vô hạn. Cần có quy tắc:

- Chỉ lưu ảnh khi người dùng xác nhận đúng.
- Không lưu ảnh quá mờ hoặc quá tối.
- Có thể giới hạn số ảnh học lại trên mỗi sản phẩm, ví dụ 20–50 ảnh.
- Có thể ưu tiên lưu các ảnh có góc nhìn khác ảnh cũ.
- Có thể cho chủ tiệm xóa ảnh học sai nếu cần.

## 9. Cơ chế độ tin cậy

Ứng dụng nên chia kết quả thành 3 mức:

### 9.1. Độ tin cậy cao

Nếu điểm giống rất cao, app có thể hiện trực tiếp sản phẩm đầu tiên nhưng vẫn nên có nút “Không đúng”.

Ví dụ:

```text
Mì Hảo Hảo tôm chua cay — 4.000đ
[Đúng rồi] [Không đúng]
```

### 9.2. Độ tin cậy trung bình

Hiển thị top 3 hoặc top 5 sản phẩm giống nhất.

```text
Có phải một trong các sản phẩm sau không?
```

Người dùng chọn đúng sản phẩm.

### 9.3. Độ tin cậy thấp

Hiển thị thông báo:

```text
Chưa tìm thấy sản phẩm phù hợp.
Bạn có muốn tạo sản phẩm mới không?
```

Vẫn có thể hiển thị danh sách gần giống để người dùng tham khảo.

## 10. Tính năng MVP

MVP phải tập trung vào một mục tiêu duy nhất:

> Chụp sản phẩm và biết giá nhanh nhất có thể.

### 10.1. Tính năng bắt buộc trong MVP

1. Đăng nhập tài khoản.
2. Tạo cửa hàng.
3. Chụp ảnh sản phẩm bằng camera.
4. AI detect và crop sản phẩm chính.
5. Tạo image embedding từ ảnh sản phẩm.
6. Tìm kiếm sản phẩm gần giống bằng vector similarity.
7. Hiển thị top 3 / top 5 sản phẩm gợi ý.
8. Người dùng xác nhận sản phẩm đúng.
9. Hiển thị giá bán.
10. Tạo sản phẩm mới nếu chưa có.
11. Nhập tên sản phẩm và giá bán.
12. Lưu ảnh sản phẩm.
13. Lưu embedding sản phẩm.
14. Cơ chế xác nhận học lại.
15. Tìm kiếm sản phẩm bằng tên.
16. Sửa giá sản phẩm.
17. Lưu lịch sử thay đổi giá.
18. Phân quyền cơ bản: chủ tiệm và người bán phụ.

### 10.2. Tính năng chưa cần làm trong MVP

Không làm ngay các phần sau để tránh phức tạp:

- quản lý tồn kho,
- nhập hàng,
- doanh thu,
- in hóa đơn,
- quét barcode,
- kết nối máy POS,
- thanh toán online,
- quản lý nhiều chi nhánh phức tạp,
- AI tự đặt giá,
- AI tự quyết sản phẩm mà không cần xác nhận.

## 11. Phase 1 — MVP thực chiến

Mục tiêu Phase 1:

> Xây dựng bản app đầu tiên có thể dùng trong tiệm thật: chụp sản phẩm → gợi ý sản phẩm → chọn đúng → hiện giá → học lại.

### 11.1. Phase 1.1 — Nền tảng tài khoản và dữ liệu

Làm trước:

1. Setup project mobile app.
2. Setup Supabase project.
3. Đăng nhập / đăng xuất.
4. Tạo bảng cửa hàng.
5. Tạo bảng người dùng.
6. Tạo bảng sản phẩm.
7. Tạo bảng ảnh sản phẩm.
8. Tạo bảng lịch sử giá.
9. Tạo phân quyền cơ bản:
   - owner: được thêm/sửa/xóa sản phẩm và sửa giá,
   - staff: được chụp và xem giá, có thể đề xuất sản phẩm nhưng không được sửa giá nếu chưa được cấp quyền.

Kết quả cần đạt:

- Người dùng đăng nhập được.
- Có cửa hàng riêng.
- Có thể thêm sản phẩm thủ công.
- Có thể nhập tên và giá sản phẩm.

### 11.2. Phase 1.2 — Chụp ảnh và lưu sản phẩm

Làm tiếp theo:

1. Màn hình camera chụp sản phẩm.
2. Upload ảnh lên Supabase Storage.
3. Lưu ảnh gốc vào bảng `product_images`.
4. Tạo màn hình thêm sản phẩm mới từ ảnh vừa chụp.
5. Nhập tên sản phẩm, giá bán, danh mục.
6. Lưu sản phẩm.

Kết quả cần đạt:

- Người dùng có thể chụp một món hàng.
- Tạo sản phẩm mới từ ảnh đó.
- Lần sau có dữ liệu để so sánh.

### 11.3. Phase 1.3 — AI crop sản phẩm

Làm sau khi flow chụp/lưu ảnh đã ổn:

1. Gửi ảnh chụp lên backend hoặc Edge Function.
2. AI phát hiện sản phẩm chính trong ảnh.
3. Crop sản phẩm ra khỏi nền.
4. Lưu ảnh crop vào Storage.
5. Gắn ảnh crop với sản phẩm.

Kết quả cần đạt:

- Mỗi lần chụp, hệ thống có ảnh crop sạch hơn để so sánh.
- Không phụ thuộc quá nhiều vào nền, tay cầm hoặc kệ hàng.

### 11.4. Phase 1.4 — Image embedding và vector search

Làm sau khi đã có ảnh crop:

1. Tạo embedding cho ảnh crop.
2. Lưu embedding vào database.
3. Bật pgvector trong Supabase PostgreSQL.
4. Viết function tìm top sản phẩm gần giống nhất.
5. Trả về danh sách top 3 / top 5 sản phẩm.

Kết quả cần đạt:

- Người dùng chụp một sản phẩm.
- App trả về danh sách sản phẩm gần giống trong hệ thống.

### 11.5. Phase 1.5 — Màn hình xác nhận kết quả

Làm tiếp:

1. Màn hình hiển thị danh sách gợi ý.
2. Mỗi item hiển thị:
   - ảnh sản phẩm,
   - tên sản phẩm,
   - giá bán,
   - điểm giống nếu cần.
3. Người dùng chọn sản phẩm đúng.
4. App hiển thị giá lớn, dễ nhìn.
5. Có nút:
   - Đúng rồi,
   - Không đúng,
   - Tạo sản phẩm mới,
   - Sửa giá.

Kết quả cần đạt:

- Người bán phụ có thể nhìn ảnh và chọn đúng sản phẩm.
- App hiện giá rõ ràng.

### 11.6. Phase 1.6 — Cơ chế xác nhận học lại

Đưa phần này vào MVP, không để sang Phase 2.

Khi người dùng chọn đúng sản phẩm:

1. Lưu ảnh gốc vừa chụp.
2. Lưu ảnh crop vừa tạo.
3. Tạo embedding cho ảnh crop.
4. Gắn ảnh và embedding này vào sản phẩm đã chọn.
5. Ghi lại event xác nhận.
6. Cập nhật thống kê số lần sản phẩm được xác nhận đúng.

Kết quả cần đạt:

- Sản phẩm càng được chụp nhiều lần, dữ liệu nhận diện càng nhiều.
- Hệ thống càng dùng càng chính xác.

### 11.7. Phase 1.7 — Sửa giá và lịch sử giá

Làm sau khi nhận diện đã chạy được:

1. Cho owner sửa giá sản phẩm.
2. Ghi lại giá cũ và giá mới.
3. Hiển thị lịch sử thay đổi giá.
4. Staff có thể xem giá nhưng không nhất thiết được sửa giá.

Kết quả cần đạt:

- Giá luôn có thể cập nhật.
- Có lịch sử để tránh nhầm lẫn.

### 11.8. Phase 1.8 — Test trong tiệm thật

Cuối Phase 1 cần test thực tế:

1. Thêm 50–100 sản phẩm thường bán.
2. Chụp mỗi sản phẩm ít nhất 2–3 góc.
3. Cho người thân bán thử.
4. Ghi nhận các lỗi:
   - AI gợi ý sai,
   - ảnh quá tối,
   - sản phẩm giống nhau bị nhầm,
   - thao tác quá chậm,
   - màn hình khó hiểu.
5. Tối ưu lại UX.

Kết quả cần đạt:

- App đủ dùng để tra giá trong tiệm thật.
- Người bán phụ có thể tự dùng mà không cần hướng dẫn nhiều.

## 12. Phase 2 — Nâng cấp sau MVP

Mục tiêu Phase 2:

> Tăng độ chính xác, tăng tốc độ thao tác, mở rộng khả năng quản lý tiệm.

### 12.1. OCR đọc chữ trên bao bì

Thêm OCR để đọc chữ trên sản phẩm:

- tên thương hiệu,
- loại sản phẩm,
- trọng lượng,
- hương vị,
- dung tích.

Ví dụ:

```text
Hảo Hảo
Tôm chua cay
75g
```

OCR giúp phân biệt các sản phẩm có bao bì giống nhau.

### 12.2. Kết hợp điểm ảnh và điểm chữ

Sau khi có OCR, hệ thống nên tính điểm tổng hợp:

```text
Điểm giống hình ảnh: 70%
Điểm giống chữ OCR: 20%
Điểm giống danh mục/thương hiệu: 10%
```

Kết quả cuối cùng sẽ chính xác hơn so với chỉ dùng image embedding.

### 12.3. Quản lý ảnh học lại

Thêm màn hình cho owner xem các ảnh đã được dùng để học lại:

- ảnh nào thuộc sản phẩm nào,
- ảnh nào bị nghi ngờ sai,
- xóa ảnh học sai,
- đặt ảnh đại diện chính cho sản phẩm.

### 12.4. Tìm kiếm nâng cao

Cho phép tìm bằng:

- tên sản phẩm,
- tên gọi tắt,
- thương hiệu,
- danh mục,
- giá,
- từ khóa OCR.

Ví dụ:

```text
mì hảo hảo
coca
nước suối
sữa hộp
bánh gạo
```

### 12.5. Giỏ hàng và tính tổng tiền

Sau khi nhận diện từng sản phẩm ổn, có thể thêm tính năng bán hàng:

1. Chụp sản phẩm.
2. Chọn đúng sản phẩm.
3. Thêm vào giỏ.
4. Nhập số lượng.
5. Tính tổng tiền.
6. Lưu đơn bán hàng.

### 12.6. Báo cáo đơn giản

Báo cáo nên làm sau khi có giỏ hàng:

- doanh thu hôm nay,
- sản phẩm bán nhiều,
- lịch sử đơn hàng,
- tổng tiền theo ngày/tháng.

### 12.7. Quản lý tồn kho

Chỉ nên làm sau khi app đã có dữ liệu bán hàng tương đối ổn.

Tính năng:

- nhập số lượng tồn,
- trừ tồn khi bán,
- cảnh báo sắp hết hàng,
- lịch sử nhập hàng.

### 12.8. Barcode là tính năng phụ

Dù ban đầu không đi theo barcode, về sau vẫn có thể thêm như lựa chọn phụ:

- nếu người dùng muốn quét mã vạch thì có thể quét,
- nếu không thì vẫn dùng chụp ảnh AI,
- barcode giúp tăng độ chính xác với một số hàng hóa đóng gói.

### 12.9. Multi-shop / SaaS

Khi app ổn định, có thể mở rộng cho nhiều cửa hàng:

- mỗi cửa hàng có dữ liệu riêng,
- nhiều nhân viên,
- phân quyền nâng cao,
- gói miễn phí / trả phí,
- backup dữ liệu,
- đồng bộ nhiều thiết bị.

## 13. Phase 3 — Sản phẩm thương mại hóa

Mục tiêu Phase 3:

> Biến ứng dụng thành sản phẩm có thể bán cho nhiều tiệm nhỏ.

### 13.1. Gói dịch vụ

Gợi ý mô hình:

#### Free

- 1 cửa hàng.
- 1–2 người dùng.
- tối đa 100 sản phẩm.
- nhận diện cơ bản.

#### Pro

- không giới hạn sản phẩm hoặc giới hạn cao hơn,
- nhiều người dùng,
- lịch sử giá,
- giỏ hàng,
- báo cáo,
- backup dữ liệu,
- hỗ trợ OCR nâng cao.

#### Business

- nhiều chi nhánh,
- phân quyền nâng cao,
- báo cáo nâng cao,
- API tích hợp,
- hỗ trợ riêng.

### 13.2. Tối ưu AI cost

Khi có nhiều người dùng, cần tối ưu chi phí AI:

- chỉ gọi AI crop/embedding khi cần,
- cache embedding,
- nén ảnh trước khi upload,
- giới hạn số ảnh học lại mỗi sản phẩm,
- dùng model nhẹ cho tác vụ đơn giản,
- dùng model mạnh chỉ khi độ tin cậy thấp.

### 13.3. Dashboard quản trị

Thêm web dashboard cho chủ tiệm:

- xem toàn bộ sản phẩm,
- sửa giá hàng loạt,
- import/export Excel,
- quản lý nhân viên,
- xem báo cáo.

## 14. Kiến trúc hệ thống đề xuất

### 14.1. Tổng quan

```text
Mobile App
  ↓
Camera chụp sản phẩm
  ↓
Backend API / Supabase Edge Function
  ↓
AI crop sản phẩm
  ↓
Image embedding
  ↓
Supabase PostgreSQL + pgvector
  ↓
Trả danh sách sản phẩm gần giống
  ↓
Người dùng xác nhận
  ↓
Lưu dữ liệu học lại
```

### 14.2. Công nghệ đề xuất

| Thành phần | Công nghệ đề xuất |
|---|---|
| Mobile app | Flutter hoặc React Native |
| Backend | Supabase Edge Functions hoặc Node.js/NestJS |
| Database | Supabase PostgreSQL |
| Vector search | pgvector |
| Lưu ảnh | Supabase Storage |
| Auth | Supabase Auth |
| AI crop/detect | Vision model hoặc model segmentation/object detection |
| Image embedding | CLIP-like embedding hoặc vision embedding model |
| OCR Phase 2 | Google ML Kit, Gemini Vision, hoặc OCR model khác |

### 14.3. Vì sao Supabase phù hợp

Supabase phù hợp vì có sẵn:

- authentication,
- PostgreSQL,
- pgvector,
- storage,
- edge functions,
- row level security,
- realtime nếu cần.

## 15. Database schema đề xuất

### 15.1. `shops`

```sql
create table shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
```

### 15.2. `profiles`

```sql
create table profiles (
  id uuid primary key,
  full_name text,
  created_at timestamptz default now()
);
```

### 15.3. `shop_members`

```sql
create table shop_members (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  user_id uuid not null references profiles(id),
  role text not null check (role in ('owner', 'staff')),
  created_at timestamptz default now(),
  unique(shop_id, user_id)
);
```

### 15.4. `products`

```sql
create table products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  name text not null,
  category text,
  brand text,
  selling_price numeric(12,2) not null default 0,
  note text,
  main_image_url text,
  is_active boolean default true,
  created_by uuid references profiles(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
```

### 15.5. `product_images`

```sql
create table product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  shop_id uuid not null references shops(id),
  original_image_url text,
  cropped_image_url text,
  source text not null default 'manual',
  is_verified boolean default false,
  quality_score numeric(5,2),
  created_by uuid references profiles(id),
  created_at timestamptz default now()
);
```

`source` có thể gồm:

```text
manual
confirmed_scan
admin_upload
```

### 15.6. `product_embeddings`

```sql
create table product_embeddings (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  product_image_id uuid references product_images(id) on delete cascade,
  shop_id uuid not null references shops(id),
  embedding vector(512),
  model_name text,
  created_at timestamptz default now()
);
```

Lưu ý: số chiều `vector(512)` có thể thay đổi tùy model embedding.

### 15.7. `scan_events`

```sql
create table scan_events (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id),
  user_id uuid references profiles(id),
  original_image_url text,
  cropped_image_url text,
  selected_product_id uuid references products(id),
  confidence_score numeric(5,2),
  result_status text check (result_status in ('matched', 'confirmed', 'created_new', 'rejected')),
  created_at timestamptz default now()
);
```

### 15.8. `price_history`

```sql
create table price_history (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  shop_id uuid not null references shops(id),
  old_price numeric(12,2),
  new_price numeric(12,2) not null,
  changed_by uuid references profiles(id),
  changed_at timestamptz default now()
);
```

### 15.9. `product_aliases`

Có thể làm ở Phase 2.

```sql
create table product_aliases (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  alias text not null,
  created_at timestamptz default now()
);
```

### 15.10. `product_ocr_keywords`

Có thể làm ở Phase 2.

```sql
create table product_ocr_keywords (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  product_image_id uuid references product_images(id) on delete cascade,
  keyword text not null,
  confidence numeric(5,2),
  created_at timestamptz default now()
);
```

## 16. API đề xuất cho MVP

### 16.1. Auth

```text
POST /auth/login
POST /auth/logout
GET /me
```

Nếu dùng Supabase Auth thì có thể không cần tự viết toàn bộ.

### 16.2. Products

```text
GET /products
GET /products/:id
POST /products
PATCH /products/:id
DELETE /products/:id
GET /products/search?q=
```

### 16.3. Scan

```text
POST /scan/image
```

Input:

```json
{
  "image": "file"
}
```

Output:

```json
{
  "scan_event_id": "uuid",
  "cropped_image_url": "https://...",
  "results": [
    {
      "product_id": "uuid",
      "name": "Mì Hảo Hảo tôm chua cay",
      "price": 4000,
      "image_url": "https://...",
      "confidence": 0.92
    }
  ]
}
```

### 16.4. Confirm scan result

```text
POST /scan/:scan_event_id/confirm
```

Input:

```json
{
  "product_id": "uuid"
}
```

Backend xử lý:

- cập nhật scan event,
- lưu ảnh vừa chụp vào `product_images`,
- tạo embedding mới,
- gắn embedding vào sản phẩm,
- đánh dấu ảnh là verified.

### 16.5. Create product from scan

```text
POST /scan/:scan_event_id/create-product
```

Input:

```json
{
  "name": "Mì Hảo Hảo tôm chua cay",
  "selling_price": 4000,
  "category": "Mì gói"
}
```

Backend xử lý:

- tạo sản phẩm mới,
- gắn ảnh scan vào sản phẩm,
- lưu embedding,
- cập nhật scan event là `created_new`.

### 16.6. Price update

```text
PATCH /products/:id/price
```

Input:

```json
{
  "new_price": 4500
}
```

Backend xử lý:

- lấy giá cũ,
- cập nhật giá mới,
- ghi `price_history`.

## 17. Màn hình app MVP

### 17.1. Màn hình đăng nhập

- Đăng nhập bằng email/số điện thoại.
- Đăng ký tài khoản chủ tiệm.

### 17.2. Màn hình chính

Các nút lớn:

```text
[Chụp sản phẩm]
[Tìm sản phẩm]
[Danh sách sản phẩm]
[Cài đặt]
```

### 17.3. Màn hình camera

- Camera full màn hình.
- Nút chụp lớn.
- Gợi ý: “Đưa sản phẩm vào giữa khung hình”.
- Có thể bật đèn flash.

### 17.4. Màn hình kết quả gợi ý

Hiển thị top sản phẩm giống nhất:

```text
Có phải sản phẩm này không?

[Ảnh] Mì Hảo Hảo tôm chua cay — 4.000đ
[Ảnh] Mì Hảo Hảo sa tế hành — 4.000đ
[Ảnh] Mì Omachi bò hầm — 8.000đ

[Không có sản phẩm đúng]
```

### 17.5. Màn hình hiển thị giá

Hiển thị cực rõ:

```text
Mì Hảo Hảo tôm chua cay

4.000đ

[Đúng rồi]
[Sửa giá]
[Chụp món khác]
```

### 17.6. Màn hình tạo sản phẩm mới

Form đơn giản:

```text
Ảnh sản phẩm
Tên sản phẩm
Giá bán
Danh mục
Ghi chú
[Lưu sản phẩm]
```

### 17.7. Màn hình danh sách sản phẩm

- Tìm kiếm theo tên.
- Xem ảnh, tên, giá.
- Sửa sản phẩm.
- Sửa giá.

### 17.8. Màn hình lịch sử giá

- Giá cũ.
- Giá mới.
- Người sửa.
- Thời gian sửa.

## 18. Logic nhận diện sản phẩm

### 18.1. Khi chụp ảnh

```text
Input: ảnh gốc từ camera
↓
Resize / nén ảnh
↓
Detect sản phẩm chính
↓
Crop sản phẩm
↓
Tạo embedding
↓
Vector search trong phạm vi shop_id
↓
Trả top 5 sản phẩm gần giống nhất
```

### 18.2. Khi xác nhận đúng sản phẩm

```text
Input: scan_event_id + product_id
↓
Lấy ảnh gốc và ảnh crop từ scan event
↓
Lưu ảnh này vào product_images
↓
Tạo embedding nếu chưa có
↓
Lưu vào product_embeddings
↓
Đánh dấu is_verified = true
↓
Cập nhật scan event result_status = confirmed
```

### 18.3. Khi tạo sản phẩm mới từ scan

```text
Input: scan_event_id + thông tin sản phẩm
↓
Tạo product mới
↓
Gắn ảnh scan vào product mới
↓
Tạo embedding cho product mới
↓
Cập nhật scan event result_status = created_new
```

## 19. Quy tắc chống nhận diện sai

### 19.1. Không tự động chốt nếu chưa đủ tin cậy

Nếu top 1 không vượt ngưỡng confidence, app phải hiện danh sách gợi ý.

Ví dụ:

```text
Top 1 >= 0.90: hiển thị sản phẩm đầu tiên, vẫn có nút Không đúng
Top 1 từ 0.65 đến 0.89: hiển thị top 3 / top 5
Top 1 < 0.65: gợi ý tạo sản phẩm mới
```

Ngưỡng này cần test thực tế rồi điều chỉnh.

### 19.2. Luôn có nút “Không đúng”

Vì AI có thể nhầm, màn hình kết quả luôn cần nút:

```text
Không đúng / Chọn sản phẩm khác / Tạo sản phẩm mới
```

### 19.3. Ghi nhận lỗi nhận diện

Nếu người dùng chọn “Không đúng”, nên lưu lại scan event để sau này phân tích.

## 20. Quy tắc UX cho tiệm tạp hóa

Ứng dụng phải:

- thao tác ít nhất có thể,
- chữ lớn,
- giá bán cực kỳ nổi bật,
- không dùng thuật ngữ kỹ thuật,
- không bắt người dùng hiểu AI,
- có thể dùng bằng một tay,
- camera mở nhanh,
- kết quả trả nhanh,
- người bán phụ chỉ cần biết chụp và chọn.

## 21. Thứ tự ưu tiên phát triển

### Ưu tiên 1 — Làm nền dữ liệu

1. Auth.
2. Shop.
3. Products.
4. Product images.
5. Price history.

### Ưu tiên 2 — Làm thao tác thủ công trước

1. Thêm sản phẩm bằng tay.
2. Upload ảnh sản phẩm.
3. Nhập giá.
4. Tìm kiếm sản phẩm bằng tên.

Lý do: trước khi AI hoạt động, app vẫn phải có dữ liệu sản phẩm.

### Ưu tiên 3 — Chụp ảnh và tạo sản phẩm từ ảnh

1. Màn hình camera.
2. Upload ảnh.
3. Tạo sản phẩm mới từ ảnh.

### Ưu tiên 4 — AI crop + embedding

1. Crop sản phẩm.
2. Tạo embedding.
3. Lưu vector.
4. Search top sản phẩm gần giống.

### Ưu tiên 5 — Xác nhận kết quả và học lại

1. Màn hình top gợi ý.
2. Người dùng chọn sản phẩm đúng.
3. Lưu ảnh vừa chụp vào sản phẩm.
4. Tạo embedding bổ sung.
5. Ghi scan event.

### Ưu tiên 6 — Sửa giá và phân quyền

1. Owner sửa giá.
2. Staff chỉ xem giá.
3. Lưu lịch sử giá.

### Ưu tiên 7 — Test thực tế

1. Nhập 50–100 sản phẩm thật.
2. Chụp thử nhiều góc.
3. Cho người nhà dùng.
4. Ghi lỗi.
5. Tối ưu UX và ngưỡng confidence.

## 22. Checklist hoàn thành Phase 1

Phase 1 được xem là hoàn thành khi:

- Người dùng đăng nhập được.
- Chủ tiệm tạo được sản phẩm.
- Chủ tiệm nhập được giá.
- Người dùng chụp ảnh sản phẩm được.
- Hệ thống crop được sản phẩm.
- Hệ thống tìm được sản phẩm gần giống.
- App hiển thị top gợi ý.
- Người dùng chọn đúng sản phẩm.
- App hiện giá bán.
- Ảnh vừa chụp được lưu lại để học thêm.
- Sửa giá có lưu lịch sử.
- Người thân bán phụ có thể dùng được mà không cần hỏi chủ tiệm liên tục.

## 23. Rủi ro kỹ thuật

### 23.1. Nhận diện sai sản phẩm giống nhau

Ví dụ:

- cùng thương hiệu nhưng khác vị,
- cùng bao bì nhưng khác trọng lượng,
- sản phẩm thay đổi mẫu mã.

Giải pháp:

- hiện top gợi ý thay vì tự chọn,
- thêm OCR ở Phase 2,
- lưu nhiều ảnh cho mỗi sản phẩm,
- cho người dùng xác nhận học lại.

### 23.2. Ảnh chụp kém chất lượng

Vấn đề:

- tối,
- rung,
- bị tay che,
- phản sáng,
- nền lộn xộn.

Giải pháp:

- hướng dẫn đưa sản phẩm vào giữa khung,
- cảnh báo ảnh quá mờ,
- bật flash,
- crop sản phẩm chính,
- không lưu ảnh học lại nếu chất lượng quá thấp.

### 23.3. Chi phí AI tăng

Giải pháp:

- nén ảnh trước khi gửi,
- cache embedding,
- không gọi AI lại nếu ảnh đã xử lý,
- giới hạn số ảnh học lại mỗi sản phẩm,
- dùng model nhẹ cho embedding.

### 23.4. Dữ liệu học sai

Nếu người dùng chọn nhầm sản phẩm, hệ thống có thể học sai.

Giải pháp:

- owner có màn hình quản lý ảnh học lại ở Phase 2,
- cho phép xóa ảnh sai,
- chỉ auto học lại khi người dùng xác nhận rõ ràng,
- ghi lại lịch sử scan event.

## 24. Nguyên tắc không làm quá sớm

Trong giai đoạn đầu, không nên làm quá nhiều tính năng phụ.

Không làm trước:

- tồn kho,
- báo cáo doanh thu,
- POS phức tạp,
- in hóa đơn,
- quản lý nhà cung cấp,
- thanh toán,
- app cho nhiều chuỗi cửa hàng.

Lý do:

Nếu chức năng cốt lõi “chụp sản phẩm → hiện giá” chưa mượt, các tính năng khác chưa có giá trị.

## 25. Prompt gợi ý cho AI code agent

Có thể đưa prompt sau cho AI code agent:

```text
Hãy đọc file concept.md này và xây dựng ứng dụng MVP theo Phase 1.

Ưu tiên làm theo đúng thứ tự:
1. Setup Supabase Auth, database schema, storage.
2. Làm mobile app với các màn hình: login, home, camera, product list, product detail, create product, scan result.
3. Làm flow thêm sản phẩm thủ công trước.
4. Làm flow chụp ảnh và tạo sản phẩm từ ảnh.
5. Tích hợp AI crop sản phẩm.
6. Tích hợp image embedding và pgvector search.
7. Làm màn hình hiển thị top sản phẩm gợi ý.
8. Làm cơ chế xác nhận học lại: khi user chọn đúng sản phẩm, lưu ảnh vừa chụp và embedding vào sản phẩm đó.
9. Làm sửa giá và lưu price_history.

Không triển khai Phase 2 trước khi Phase 1 chạy ổn.
Code cần rõ ràng, chia module, có README hướng dẫn setup local và Supabase.
```

## 26. Kết luận

Ứng dụng nên đi theo hướng:

```text
Chụp ảnh sản phẩm
→ AI cắt sản phẩm
→ Tạo embedding
→ So sánh với kho sản phẩm
→ Hiển thị top sản phẩm gần giống
→ Người dùng xác nhận
→ Hiện giá
→ Lưu ảnh vừa chụp để hệ thống học lại
```

Điểm quan trọng nhất của MVP là:

> Không cần AI hoàn hảo ngay từ đầu. Chỉ cần AI gợi ý đủ tốt, người dùng xác nhận đúng, và hệ thống học lại sau mỗi lần xác nhận.

Như vậy ứng dụng càng dùng càng chính xác và phù hợp với dữ liệu thật của từng tiệm tạp hóa.
