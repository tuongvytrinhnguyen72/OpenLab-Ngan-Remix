/**
 * Góc nhìn camera MẶC ĐỊNH khi mở app (Tran yêu cầu 05/12/2026): mở app
 * lên phải thấy bộ xương đứng góc phải phòng (6,6; 0; −3,3) NGAY.
 *
 * Giá trị đã kiểm chứng bằng phép chiếu camera thật (phép chiếu phối cảnh,
 * FOV dọc 54° màn ngang / 50° màn dọc) với các điểm mốc: đầu xương
 * (6,6; 1,78; −3,3), chân đế (6,6; 0; −3,3), tâm bàn (0; 0,82; 0),
 * ổ điện âm sàn (0,3; 0; 0,28), mép trên bảng đen (y = 3,10):
 * - Màn ngang (16:9, 4:3): thấy đủ xương + bàn + toàn bộ bảng đen + ổ điện.
 * - Màn dọc điện thoại (tỉ lệ tới 0,43): thấy đủ xương + bàn + ổ điện
 *   (mép trên bảng đen không thể lọt khung hẹp cùng lúc với xương — giới
 *   hạn hình học, bảng đen vốn đã ngoài khung ở góc dọc cũ).
 * Góc dọc dùng chéo trái-trước để xương lẫn bàn cùng lọt khung hẹp; khoảng
 * cách camera–điểm ngắm 7,62 m < OrbitControls maxDistance 8,5 m nên không
 * bị bóp lại khi mở app.
 */
export interface DefaultCameraView {
  position: [number, number, number];
  target: [number, number, number];
}

export function getDefaultCameraView(isPortraitMobile: boolean): DefaultCameraView {
  if (isPortraitMobile) {
    return { position: [-2.5, 2.2, 4.2], target: [2.5, 0.9, -1.4] };
  }
  return { position: [0.0, 3.2, 5.2], target: [0.8, 0.7, -0.5] };
}
