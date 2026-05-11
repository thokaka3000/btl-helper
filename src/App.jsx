import { useState, useMemo } from "react";

// ─── PALETTE ─────────────────────────────────────────────────────────────────
const C = {
  common: "#8b5cf6", server: "#10b981", client: "#3b82f6",
  bg: "#0f172a", card: "#1e293b", border: "#334155",
  text: "#e2e8f0", muted: "#94a3b8", dim: "#475569",
  code: "#a5f3fc", note: "#fbbf24", link: "#86efac",
};

// ─── KHO FILE (toàn bộ ~80 file với ý nghĩa) ──────────────────────────────
const FILE_GROUPS = [
  {
    label: "📁 common / enums", mod: "common",
    desc: "Các hằng số liệt kê — dùng chung ở cả server lẫn client",
    files: [
      { name: "Role.java", path: "common/.../enums/Role.java", meaning: "Enum định nghĩa 3 loại người dùng: BIDDER (người đặt giá), SELLER (người bán), ADMIN (quản trị). Dùng để phân quyền xuyên suốt hệ thống — từ PermissionChecker đến FXML Sidebar." },
      { name: "AuctionStatus.java", path: "common/.../enums/AuctionStatus.java", meaning: "Vòng đời của phiên đấu giá: OPEN (đã tạo, chưa đến giờ) → RUNNING (đang chạy, nhận bid) → FINISHED (hết giờ, có winner) → PAID (đã thanh toán) / CANCELED (bị hủy). AuctionScheduler dùng enum này để quyết định action tiếp theo." },
      { name: "ItemType.java", path: "common/.../enums/ItemType.java", meaning: "Loại sản phẩm: ELECTRONICS, ART, VEHICLE. ItemFactory.create() nhận vào ItemType để quyết định tạo Electronics/Art/Vehicle. Cũng hiển thị trong ComboBox trên UI." },
      { name: "ResponseStatus.java", path: "common/.../enums/ResponseStatus.java", meaning: "Trạng thái response: SUCCESS, ERROR, UNAUTHORIZED, NOT_FOUND... ResponseFactory dùng để set status cho mọi response gửi về client." },
      { name: "BidType.java", path: "common/.../enums/BidType.java", meaning: "Loại bid: MANUAL (người dùng tự đặt) hoặc AUTO (hệ thống tự đặt thay user qua AutoBidService). BidTransaction lưu trường này để phân biệt nguồn gốc bid." },
    ]
  },
  {
    label: "📁 common / protocol", mod: "common",
    desc: "Giao thức truyền thông — định nghĩa cấu trúc JSON gửi qua socket",
    files: [
      { name: "MessageType.java", path: "common/.../protocol/MessageType.java", meaning: "Enum liệt kê TẤT CẢ loại message: LOGIN, REGISTER, PLACE_BID, BID_UPDATE, AUCTION_CLOSED, SUBSCRIBE_AUCTION... RequestRouter đọc field 'type' này để điều hướng. Client và server phải dùng cùng enum này — đó là lý do nó ở module common." },
      { name: "Request.java", path: "common/.../protocol/Request.java", meaning: "Generic wrapper cho mọi request từ client → server. Có 4 field quan trọng: type (MessageType), requestId (UUID để ghép response), token (session token), data (DTO cụ thể như LoginRequest hoặc PlaceBidRequest). Dùng Generic <T> để data có thể là bất kỳ loại DTO nào." },
      { name: "Response.java", path: "common/.../protocol/Response.java", meaning: "Generic wrapper cho mọi response từ server → client. Có: type, requestId (khớp với request gốc), success (boolean), message (thông báo cho user), data (DTO kết quả). requestId là chìa khóa để PendingRequestRegistry ghép cặp request-response bất đồng bộ." },
      { name: "ErrorResponse.java", path: "common/.../protocol/ErrorResponse.java", meaning: "DTO đặc biệt cho trường hợp lỗi — chứa errorCode và message mô tả lỗi. ResponseFactory.error() tạo Response với data là ErrorResponse. Client hiển thị message này cho người dùng." },
    ]
  },
  {
    label: "📁 common / dto / auth", mod: "common",
    desc: "Data Transfer Objects cho đăng nhập / đăng ký",
    files: [
      { name: "LoginRequest.java", path: "common/.../dto/auth/LoginRequest.java", meaning: "DTO gửi từ client: {username, password}. Chỉ chứa data thuần — không có logic. ClientAuthService tạo object này và bọc vào Request<LoginRequest>. AuthService nhận ra và gọi userDao.findByUsername()." },
      { name: "LoginResponse.java", path: "common/.../dto/auth/LoginResponse.java", meaning: "DTO server trả về khi login thành công: {token, role, userId, username}. Token là UUID dùng cho mọi request sau. Client lưu vào AppContext.setToken(). Role quyết định navigate đến dashboard nào." },
      { name: "RegisterRequest.java", path: "common/.../dto/auth/RegisterRequest.java", meaning: "DTO đăng ký: {username, password, fullName, role}. Chứa thêm fullName và role vì người dùng chọn vai trò khi đăng ký (Bidder hoặc Seller). Admin chỉ được tạo bởi admin khác." },
      { name: "RegisterResponse.java", path: "common/.../dto/auth/RegisterResponse.java", meaning: "Kết quả đăng ký: {userId, username, message}. Đăng ký thành công → client tự động chuyển sang màn hình Login (không auto-login vì cần xác nhận)." },
    ]
  },
  {
    label: "📁 common / dto / bid", mod: "common",
    desc: "DTOs cho đấu giá — phần core nhất của hệ thống",
    files: [
      { name: "PlaceBidRequest.java", path: "common/.../dto/bid/PlaceBidRequest.java", meaning: "DTO đặt giá: {auctionId, amount}. Đây là DTO được dùng nhiều nhất trong hệ thống. BidService.placeBid() nhận auctionId để tìm lock đúng auction, amount để so sánh với currentPrice." },
      { name: "PlaceBidResponse.java", path: "common/.../dto/bid/PlaceBidResponse.java", meaning: "Kết quả đặt giá: {accepted, auctionId, currentPrice, highestBidder, newEndTime, wasExtended}. wasExtended=true khi anti-sniping kích hoạt. Client dùng newEndTime để reset đồng hồ đếm ngược." },
      { name: "BidUpdateEvent.java", path: "common/.../dto/bid/BidUpdateEvent.java", meaning: "Event realtime server PUSH đến client (không phải response): {auctionId, amount, bidderUsername, timestamp, newEndTime}. BroadcastService gửi cho TẤT CẢ client đang subscribe auction này ngay sau khi bid thành công. LiveBiddingController nhận để cập nhật UI, thêm điểm vào LineChart." },
      { name: "BidDto.java", path: "common/.../dto/bid/BidDto.java", meaning: "Read-only representation của một bid trong lịch sử: {id, auctionId, bidderUsername, amount, createdAt}. Dùng trong BidHistoryResponse và BidHistoryViewModel để hiển thị bảng lịch sử bid." },
      { name: "AutoBidRequest.java", path: "common/.../dto/bid/AutoBidRequest.java", meaning: "DTO đặt auto-bid: {auctionId, maxBid, increment}. AutoBidService lưu rule này vào bảng auto_bids. Khi có bid mới, AutoBidService kiểm tra xem có auto-bid nào cần kích hoạt không." },
      { name: "BidHistoryRequest.java", path: "common/.../dto/bid/BidHistoryRequest.java", meaning: "Request lịch sử bid: {auctionId, page, pageSize}. Hỗ trợ phân trang để không load tất cả bid cùng lúc khi auction có nhiều bid." },
    ]
  },
  {
    label: "📁 common / dto / auction", mod: "common",
    desc: "DTOs cho quản lý phiên đấu giá",
    files: [
      { name: "AuctionDto.java", path: "common/.../dto/auction/AuctionDto.java", meaning: "Full representation của auction: {id, item, seller, currentPrice, highestBidder, startTime, endTime, status, version}. AuctionMapper chuyển từ Auction model sang AuctionDto trước khi gửi về client." },
      { name: "AuctionSummaryDto.java", path: "common/.../dto/auction/AuctionSummaryDto.java", meaning: "Bản tóm tắt nhẹ hơn AuctionDto — chỉ có thông tin để hiển thị trong card danh sách: {id, itemName, itemType, currentPrice, status, endTime, imageUrl}. AuctionListController dùng để tạo AuctionCard cho từng phiên." },
      { name: "AuctionDetailResponse.java", path: "common/.../dto/auction/AuctionDetailResponse.java", meaning: "Response đầy đủ khi client xem chi tiết auction: {auction, recentBids, userHasBid, userIsHighestBidder}. Gộp nhiều query DB vào 1 response để tránh round-trip nhiều lần." },
      { name: "AuctionClosedEvent.java", path: "common/.../dto/auction/AuctionClosedEvent.java", meaning: "Event server PUSH khi auction kết thúc: {auctionId, finalPrice, winnerUsername, winnerId}. AuctionScheduler tạo event này sau khi closeExpiredAuctions(). LiveBiddingController nhận để disable nút bid và hiện banner winner." },
      { name: "TimeExtendedEvent.java", path: "common/.../dto/auction/TimeExtendedEvent.java", meaning: "Event anti-sniping: {auctionId, newEndTime, extendedBySeconds}. Server gửi khi bid xảy ra trong X giây cuối và endTime được gia hạn. Client reset countdown timer về newEndTime." },
      { name: "CreateAuctionRequest.java", path: "common/.../dto/auction/CreateAuctionRequest.java", meaning: "Request tạo auction: {itemId, startTime, endTime, startingPrice}. Hoặc kết hợp cả CreateItemRequest nếu tạo item mới cùng lúc. AuctionService validate startTime < endTime trước khi insert." },
    ]
  },
  {
    label: "📁 common / model", mod: "common",
    desc: "Các lớp domain model — xương sống của OOP",
    files: [
      { name: "Entity.java", path: "common/.../model/Entity.java", meaning: "Abstract class gốc của tất cả model: {id, createdAt}. Có abstract method printInfo() buộc subclass phải override. Encapsulation: id và createdAt là protected — subclass truy cập được nhưng ngoài không new được trực tiếp." },
      { name: "User.java", path: "common/.../model/User.java", meaning: "Abstract class kế thừa Entity, thêm: {username, passwordHash, fullName, role, active}. abstract vì không tạo 'User chung' được — phải là Bidder, Seller hoặc Admin cụ thể. Encapsulation: passwordHash là private, không có getter public — chỉ AuthService được dùng qua PasswordHasher." },
      { name: "Bidder.java", path: "common/.../model/Bidder.java", meaning: "Concrete class extends User, role=BIDDER. Override printInfo() → Polymorphism. Có thể thêm field riêng như totalBidsPlaced, winRate. UserMapper kiểm tra role để quyết định tạo Bidder hay Seller." },
      { name: "Seller.java", path: "common/.../model/Seller.java", meaning: "Concrete class extends User, role=SELLER. Override printInfo(). Có thể thêm field như totalAuctionsCreated, rating. Server kiểm tra role SELLER trước khi cho phép CREATE_AUCTION." },
      { name: "Admin.java", path: "common/.../model/Admin.java", meaning: "Concrete class extends User, role=ADMIN. Có quyền cao nhất: lock user, cancel auction. AdminController chỉ xử lý request khi session có role=ADMIN." },
      { name: "Item.java", path: "common/.../model/Item.java", meaning: "Abstract class extends Entity: {sellerId, type, name, description, startingPrice, imagePath}. Abstract method validate() để subclass kiểm tra điều kiện riêng. ItemFactory là nơi duy nhất tạo Item — Factory Method Pattern." },
      { name: "Electronics.java", path: "common/.../model/Electronics.java", meaning: "Concrete extends Item, type=ELECTRONICS. Override printInfo() = 'Thiết bị điện tử: {name}'. Có thể thêm field đặc thù như brand, warrantyMonths. Minh họa Inheritance + Polymorphism trong OOP." },
      { name: "Art.java", path: "common/.../model/Art.java", meaning: "Concrete extends Item, type=ART. Override printInfo() = 'Tác phẩm nghệ thuật: {name}'. Có thể thêm artist, medium. Cùng interface nhưng behavior khác → Polymorphism." },
      { name: "Vehicle.java", path: "common/.../model/Vehicle.java", meaning: "Concrete extends Item, type=VEHICLE. Override printInfo() = 'Phương tiện: {name}'. Có thể thêm year, mileage, licensePlate." },
      { name: "Auction.java", path: "common/.../model/Auction.java", meaning: "Model trung tâm: {id, itemId, sellerId, currentPrice, highestBidderId, startTime, endTime, status, version}. Field version là trái tim của Optimistic Locking — tăng 1 sau mỗi UPDATE. Method isRunningAt(now) kiểm tra trạng thái tại thời điểm cụ thể." },
      { name: "BidTransaction.java", path: "common/.../model/BidTransaction.java", meaning: "Ghi lại mỗi lần bid: {id, auctionId, bidderId, amount, createdAt, bidType}. Immutable sau khi tạo — không ai được sửa lịch sử bid. bidType phân biệt MANUAL (tay) và AUTO (hệ thống tự đặt)." },
      { name: "AutoBidRule.java", path: "common/.../model/AutoBidRule.java", meaning: "Quy tắc auto-bid của user: {id, auctionId, bidderId, maxBid, increment, active, createdAt}. AutoBidService đọc bảng auto_bids và so sánh với currentPrice để quyết định có auto-bid không." },
    ]
  },
  {
    label: "📁 common / exception", mod: "common",
    desc: "Custom exceptions — phân loại lỗi rõ ràng thay vì dùng Exception chung",
    files: [
      { name: "AuctionException.java", path: "common/.../exception/AuctionException.java", meaning: "Base exception của toàn hệ thống — extends RuntimeException (unchecked). Không cần khai báo throws ở method signature. Mọi custom exception khác extends class này, giúp ClientHandler catch 1 lần là xử lý được tất cả." },
      { name: "InvalidBidException.java", path: "common/.../exception/InvalidBidException.java", meaning: "Ném khi bid không hợp lệ: giá thấp hơn currentPrice, giá âm, seller tự bid. BidService.validate() ném exception này. ClientHandler bắt → ResponseFactory.error(e.getMessage()) → gửi về client hiện thông báo lỗi." },
      { name: "AuctionClosedException.java", path: "common/.../exception/AuctionClosedException.java", meaning: "Ném khi cố bid vào auction không RUNNING (OPEN, FINISHED, CANCELED). BidService kiểm tra status auction ngay sau khi lock — trong critical section để tránh race condition." },
      { name: "AuthenticationException.java", path: "common/.../exception/AuthenticationException.java", meaning: "Ném khi xác thực thất bại: username không tồn tại, sai password, token hết hạn. PermissionChecker ném khi token không có trong SessionManager. HTTP status tương đương: 401 Unauthorized." },
      { name: "AuthorizationException.java", path: "common/.../exception/AuthorizationException.java", meaning: "Ném khi có quyền login nhưng không đủ quyền thực hiện action: BIDDER cố tạo auction, account bị lock. HTTP status tương đương: 403 Forbidden." },
      { name: "NotFoundException.java", path: "common/.../exception/NotFoundException.java", meaning: "Ném khi tìm không thấy entity: auctionId không tồn tại, userId không tồn tại. Các DAO trả Optional.empty() → Service gọi .orElseThrow(() -> new NotFoundException(...))." },
      { name: "ValidationException.java", path: "common/.../exception/ValidationException.java", meaning: "Ném khi dữ liệu input không hợp lệ: email sai format, password quá ngắn, startTime > endTime. Phân biệt với InvalidBidException (lỗi business logic) — ValidationException là lỗi dữ liệu thuần." },
      { name: "DataAccessException.java", path: "common/.../exception/DataAccessException.java", meaning: "Ném khi có lỗi database: SQL error, optimistic lock conflict (0 rows updated), connection error. TransactionManager bắt SQLException và wrap thành DataAccessException để tầng service không cần biết chi tiết SQL." },
    ]
  },
  {
    label: "📁 server / socket", mod: "server",
    desc: "Tầng socket — nhận và gửi message TCP",
    files: [
      { name: "SocketServer.java", path: "server/.../socket/SocketServer.java", meaning: "Mở ServerSocket tại port 8080. Vòng lặp vô hạn accept() chờ client. Mỗi client mới → tạo ClientSession + ClientHandler trên thread riêng. Đa luồng: 10 client = 10 thread chạy song song." },
      { name: "ClientHandler.java", path: "server/.../socket/ClientHandler.java", meaning: "Implements Runnable — chạy trên thread riêng cho mỗi client. Vòng lặp: đọc dòng JSON → JsonMapper.parse() → router.route() → JsonMapper.toJson() → ghi về client. Bắt mọi exception để gửi error response thay vì crash thread." },
      { name: "ClientSession.java", path: "server/.../socket/ClientSession.java", meaning: "Bọc Socket + metadata người dùng đang kết nối: {socket, writer, reader, userId, role, sessionId}. userId và role được set sau khi PermissionChecker xác thực token. ClientConnectionRegistry lưu danh sách ClientSession để broadcast." },
      { name: "ClientConnectionRegistry.java", path: "server/.../socket/ClientConnectionRegistry.java", meaning: "Singleton lưu Map<auctionId → Set<ClientSession>>. subscribeToAuction() thêm session vào set. getSubscribers() trả set để BroadcastService iterate gửi event. ConcurrentHashMap và ConcurrentHashSet đảm bảo thread-safe khi nhiều thread subscribe/unsubscribe cùng lúc." },
      { name: "RequestRouter.java", path: "server/.../socket/RequestRouter.java", meaning: "Trung tâm điều phối — đọc MessageType → gọi đúng Controller. Trước khi route: gọi PermissionChecker cho mọi request trừ LOGIN/REGISTER (public). Sau khi route: trả Response cho ClientHandler để gửi về client." },
    ]
  },
  {
    label: "📁 server / controller", mod: "server",
    desc: "Tầng Controller — nhận request đã được parse, gọi Service",
    files: [
      { name: "AuthController.java", path: "server/.../controller/AuthController.java", meaning: "Xử lý LOGIN và REGISTER. Nhận Request<LoginRequest>, extract data, gọi authService.login(). Không có logic nghiệp vụ — chỉ chuyển tiếp. Bắt exception từ service và wrap thành Response lỗi." },
      { name: "BidController.java", path: "server/.../controller/BidController.java", meaning: "Xử lý PLACE_BID và GET_BID_HISTORY. Lấy bidderId từ session (đã được PermissionChecker set). Gọi bidService.placeBid(auctionId, bidderId, amount). Không tự quyết định gì — toàn bộ logic ở BidService." },
      { name: "AuctionController.java", path: "server/.../controller/AuctionController.java", meaning: "Xử lý GET_AUCTIONS, GET_AUCTION_DETAIL, SUBSCRIBE_AUCTION, UNSUBSCRIBE_AUCTION. subscribe() gọi clientRegistry.subscribeToAuction() — đăng ký session nhận BID_UPDATE. unsubscribe() dọn dẹp khi client rời màn hình." },
      { name: "ItemController.java", path: "server/.../controller/ItemController.java", meaning: "Xử lý CREATE_ITEM, UPDATE_ITEM, DELETE_ITEM. Kiểm tra role=SELLER. Gọi itemService → ItemFactory tạo đúng loại Item → itemDao.insert(). DELETE kiểm tra item chưa có auction RUNNING mới cho xóa." },
      { name: "AdminController.java", path: "server/.../controller/AdminController.java", meaning: "Xử lý ADMIN_GET_USERS, ADMIN_LOCK_USER, ADMIN_CANCEL_AUCTION... Kiểm tra role=ADMIN. CANCEL_AUCTION: đặt status=CANCELED, broadcast AUCTION_CLOSED với winnerUsername=null." },
      { name: "DashboardController.java", path: "server/.../controller/DashboardController.java", meaning: "Xử lý GET_DASHBOARD_SUMMARY và GET_MARKET_FEED. Tổng hợp data từ nhiều DAO: số auction đang chạy, bid gần nhất, auction sắp kết thúc... DashboardService gộp nhiều query thành 1 response." },
    ]
  },
  {
    label: "📁 server / service", mod: "server",
    desc: "Tầng Service — toàn bộ business logic ở đây",
    files: [
      { name: "AuthService.java", path: "server/.../service/AuthService.java", meaning: "Logic đăng nhập/đăng ký: tìm user bằng username, verify bcrypt hash, tạo session token. Register: check username unique, hash password, insert user. Logic password không bao giờ để ở Controller hay DAO." },
      { name: "BidService.java", path: "server/.../service/BidService.java", meaning: "TIM QUAN TRỌNG NHẤT. placeBid() chiếm ReentrantLock → đọc auction → validate 4 điều kiện → insert bid → update auction (version++) → anti-sniping check → broadcast BidUpdateEvent → unlock. Toàn bộ nằm trong try-finally để lock luôn được giải phóng." },
      { name: "AuctionService.java", path: "server/.../service/AuctionService.java", meaning: "Logic vòng đời auction: createAuction() tạo Auction với status=OPEN, activateReadyAuctions() chuyển OPEN→RUNNING, closeExpiredAuctions() chuyển RUNNING→FINISHED và xác định winner. Được AuctionScheduler gọi định kỳ." },
      { name: "AutoBidService.java", path: "server/.../service/AutoBidService.java", meaning: "Xử lý auto-bidding: sau mỗi bid thành công, kiểm tra bảng auto_bids xem có auto-bid nào cần kích hoạt không. So sánh maxBid với currentPrice + increment. Nếu có → gọi bidService.placeBid() với bidderId là chủ auto-bid. Ưu tiên theo createdAt (đăng ký trước được ưu tiên)." },
      { name: "BroadcastService.java", path: "server/.../service/BroadcastService.java", meaning: "Observer Subject — gửi event đến tất cả subscriber. broadcastBidUpdate(), broadcastAuctionClosed(), broadcastTimeExtended(). Dùng parallelStream() để gửi đến nhiều client cùng lúc. Bắt IOException khi client đã ngắt kết nối → xóa khỏi registry." },
      { name: "ItemService.java", path: "server/.../service/ItemService.java", meaning: "CRUD item: gọi ItemFactory.create() với ItemType để tạo đúng loại, validate dữ liệu, gọi itemDao. Delete kiểm tra ràng buộc: auction RUNNING dùng item này thì không xóa được." },
      { name: "DashboardService.java", path: "server/.../service/DashboardService.java", meaning: "Tổng hợp thống kê dashboard: gọi nhiều DAO cùng lúc để lấy số liệu. Trả DashboardSummaryDto chứa StatCardDto[] và MarketFeedDto[] (các auction đang hot)." },
    ]
  },
  {
    label: "📁 server / dao", mod: "server",
    desc: "Tầng DAO — interface + implement SQLite. Chỉ đọc/ghi DB, không có business logic",
    files: [
      { name: "Database.java", path: "server/.../dao/Database.java", meaning: "Singleton quản lý JDBC Connection đến SQLite. private constructor ngăn new Database(). getInstance() synchronized để thread-safe. Bật WAL (đọc song song), foreign_keys (kiểm tra FK), busy_timeout=5000ms (chờ lock). Mọi DAO lấy connection từ đây." },
      { name: "TransactionManager.java", path: "server/.../dao/TransactionManager.java", meaning: "Bọc nhiều thao tác DB vào 1 transaction. inTransaction(Callable): setAutoCommit(false) → chạy code → commit hoặc rollback nếu exception. Đảm bảo INSERT bid và UPDATE auction xảy ra cùng lúc hoặc không cái nào xảy ra (Atomicity)." },
      { name: "UserDao.java", path: "server/.../dao/UserDao.java", meaning: "Interface định nghĩa contract: findByUsername(), findById(), insert(), updateStatus()... Tách interface khỏi implementation để dễ test (mock) và dễ thay DB (SQLite → PostgreSQL chỉ cần viết impl mới)." },
      { name: "SQLiteUserDao.java", path: "server/.../dao/sqlite/SQLiteUserDao.java", meaning: "Implementation của UserDao cho SQLite. Dùng PreparedStatement tránh SQL Injection. findByUsername(): SELECT * FROM users WHERE username=?. Kết quả ResultSet → UserMapper.fromResultSet() → User object." },
      { name: "SQLiteAuctionDao.java", path: "server/.../dao/sqlite/SQLiteAuctionDao.java", meaning: "Implementation quan trọng: updateAfterBid() dùng WHERE version=? (Optimistic Locking). findExpiredRunning() dùng bởi Scheduler. findOpenReadyToStart() kích hoạt auction đến giờ. AuctionMapper chuyển ResultSet → Auction." },
      { name: "SQLiteBidDao.java", path: "server/.../dao/sqlite/SQLiteBidDao.java", meaning: "insert() lưu BidTransaction vào bảng bids. findByAuction() trả danh sách bid ORDER BY amount DESC để hiển thị lịch sử. Chỉ INSERT và SELECT — không UPDATE hay DELETE (lịch sử bid là bất biến)." },
      { name: "SQLiteAutoBidDao.java", path: "server/.../dao/sqlite/SQLiteAutoBidDao.java", meaning: "Quản lý auto_bids: findActiveByAuction() lấy tất cả auto-bid đang active cho 1 auction, deactivate() khi maxBid bị vượt qua. AutoBidService gọi đây sau mỗi bid thành công để kiểm tra trigger." },
    ]
  },
  {
    label: "📁 server / mapper", mod: "server",
    desc: "Chuyển đổi ResultSet → Model object (tránh viết lặp lại)",
    files: [
      { name: "UserMapper.java", path: "server/.../mapper/UserMapper.java", meaning: "fromResultSet(rs): đọc từng cột từ ResultSet, tạo đúng subclass theo role: rs.getString('role') = 'BIDDER' → new Bidder(...). toDto(user): chuyển User → UserDto để gửi về client (loại bỏ passwordHash). Tách mapping logic ra riêng giúp DAO gọn hơn." },
      { name: "AuctionMapper.java", path: "server/.../mapper/AuctionMapper.java", meaning: "fromResultSet(rs) → Auction. toDto(auction, item, seller) → AuctionDto gộp thông tin từ 3 bảng. toSummary(auction, item) → AuctionSummaryDto nhẹ hơn cho danh sách. Mapper ngăn data leakage — không vô tình gửi field nhạy cảm về client." },
      { name: "BidMapper.java", path: "server/.../mapper/BidMapper.java", meaning: "fromResultSet(rs) → BidTransaction. toDto(bid, username) → BidDto (thêm username từ join query). Mapper xử lý type conversion: rs.getDouble('amount') → BigDecimal để tránh floating point error." },
      { name: "ItemMapper.java", path: "server/.../mapper/ItemMapper.java", meaning: "fromResultSet(rs) → Item subclass đúng loại dựa trên cột 'type'. Tương tự UserMapper — Factory logic trong mapper. toDto(item) → ItemDto bỏ bớt field không cần." },
    ]
  },
  {
    label: "📁 server / security", mod: "server",
    desc: "Bảo mật — xác thực, phân quyền, quản lý phiên",
    files: [
      { name: "PasswordHasher.java", path: "server/.../security/PasswordHasher.java", meaning: "Dùng BCrypt — hàm băm một chiều cho password. hash(raw): tạo hash từ password thô (khi register). verify(raw, hash): kiểm tra password nhập khớp hash lưu trong DB (khi login). Không bao giờ lưu password thô — nếu DB bị lộ cũng không lấy được password." },
      { name: "SessionManager.java", path: "server/.../security/SessionManager.java", meaning: "Singleton lưu ConcurrentHashMap<token, SessionToken>. createSession(): tạo UUID token → lưu vào map → trả token cho client. getSession(token): tìm SessionToken → trả Optional. invalidate(token): xóa session khi logout. Thread-safe vì ConcurrentHashMap." },
      { name: "SessionToken.java", path: "server/.../security/SessionToken.java", meaning: "Java record (immutable): {token, userId, role, createdAt}. Immutable vì sau khi tạo không ai được sửa userId hay role của session. PermissionChecker dùng role để kiểm tra quyền." },
      { name: "PermissionChecker.java", path: "server/.../security/PermissionChecker.java", meaning: "check(token, session): gọi sessionManager.getSession(token), nếu không có → AuthenticationException. Set userId và role vào ClientSession để Controller dùng. requireRole(session, Role.SELLER): ném AuthorizationException nếu không đúng role." },
    ]
  },
  {
    label: "📁 server / concurrency", mod: "server",
    desc: "Xử lý đồng thời — trái tim chống race condition",
    files: [
      { name: "LockRegistry.java", path: "server/.../concurrency/LockRegistry.java", meaning: "ConcurrentHashMap<Long, ReentrantLock> — mỗi auctionId có 1 lock riêng. getLock(auctionId): computeIfAbsent tạo lock mới nếu chưa có (atomic). Auction 5 và auction 6 lock riêng nhau — không ảnh hưởng nhau. Nếu dùng 1 lock cho cả server → tắc nghẽn kinh khủng." },
      { name: "AuctionLockManager.java", path: "server/.../concurrency/AuctionLockManager.java", meaning: "executeLocked(auctionId, Callable): lấy lock từ LockRegistry → lock.lock() (blocking) → chạy Callable → lock.unlock() trong finally. BidService gọi executeLocked thay vì tự lock/unlock để tránh quên unlock. Pattern: template method an toàn." },
    ]
  },
  {
    label: "📁 server / observer", mod: "server",
    desc: "Observer Pattern — realtime notification",
    files: [
      { name: "AuctionObserver.java", path: "server/.../observer/AuctionObserver.java", meaning: "Interface Observer: onBidUpdate(BidUpdateEvent), onAuctionClosed(AuctionClosedEvent), onTimeExtended(TimeExtendedEvent). ClientSession implements interface này — mỗi client là 1 observer. Cho phép thêm loại observer mới (log file, analytics...) mà không sửa BroadcastService." },
      { name: "AuctionSubject.java", path: "server/.../observer/AuctionSubject.java", meaning: "Abstract class Subject trong Observer Pattern: addObserver(), removeObserver(), notifyObservers(auctionId, event). BroadcastService extends AuctionSubject, ClientConnectionRegistry cung cấp danh sách observer. Tách việc quản lý danh sách khỏi logic notify." },
      { name: "AuctionEventType.java", path: "server/.../observer/AuctionEventType.java", meaning: "Enum các loại event realtime: BID_PLACED, AUCTION_STARTED, AUCTION_CLOSED, TIME_EXTENDED. AuctionSubject.notifyObservers() nhận eventType để observer biết xử lý thế nào." },
    ]
  },
  {
    label: "📁 server / scheduler", mod: "server",
    desc: "Cron job tự động",
    files: [
      { name: "AuctionScheduler.java", path: "server/.../scheduler/AuctionScheduler.java", meaning: "ScheduledExecutorService chạy mỗi 5 giây: (1) activateReadyAuctions() — find WHERE status='OPEN' AND start_time<=now → UPDATE status='RUNNING' → broadcast. (2) closeExpiredAuctions() — find WHERE status='RUNNING' AND end_time<now → UPDATE status='FINISHED' → tìm winner → broadcast AUCTION_CLOSED." },
    ]
  },
  {
    label: "📁 server / factory", mod: "server",
    desc: "Factory Method Pattern",
    files: [
      { name: "ItemFactory.java", path: "server/.../factory/ItemFactory.java", meaning: "Factory Method Pattern: create(ItemType, sellerId, name, desc, price) → switch(type) → new Electronics/Art/Vehicle. Người gọi không cần biết class cụ thể. Muốn thêm loại Jewelry: chỉ tạo class Jewelry extends Item và thêm case JEWELRY trong factory. Open/Closed Principle." },
    ]
  },
  {
    label: "📁 client / network", mod: "client",
    desc: "Tầng mạng phía client — gửi request, nhận response/event",
    files: [
      { name: "SocketClient.java", path: "client/.../network/SocketClient.java", meaning: "Mở TCP Socket đến server:8080. send(Request): JsonMapper.toJson() + '\\n' → writer.write() → flush(). Flush quan trọng vì BufferedWriter ghi vào buffer trước, flush() mới thực sự gửi qua mạng." },
      { name: "MessageListener.java", path: "client/.../network/MessageListener.java", meaning: "Implements Runnable, chạy trên background thread riêng. Vòng lặp: reader.readLine() (blocking — dừng chờ server gửi) → JsonMapper.fromJson() → ServerEventDispatcher.dispatch(). Không chạy trên UI thread để UI không bị đơ." },
      { name: "ServerEventDispatcher.java", path: "client/.../network/ServerEventDispatcher.java", meaning: "Phân phối message từ server: nếu có requestId → pendingRegistry.resolve() (ghép về callback đang chờ). Nếu là event realtime (BID_UPDATE, AUCTION_CLOSED) → tìm controller đang active → gọi method tương ứng. Platform.runLater() để đảm bảo gọi trên UI thread." },
      { name: "PendingRequestRegistry.java", path: "client/.../network/PendingRequestRegistry.java", meaning: "ConcurrentHashMap<requestId, Consumer<Response>> — lưu callback cho request đang chờ. register(requestId, callback): lưu. resolve(requestId, response): lấy callback ra, gọi, xóa khỏi map. Giải quyết bài toán bất đồng bộ: gửi request rồi không biết khi nào có response." },
      { name: "ConnectionState.java", path: "client/.../network/ConnectionState.java", meaning: "Enum trạng thái kết nối: CONNECTING, CONNECTED, DISCONNECTED, RECONNECTING. SocketClient set state này, TopBarController hiển thị indicator kết nối. Khi DISCONNECTED → disable mọi button cần network." },
    ]
  },
  {
    label: "📁 client / app", mod: "client",
    desc: "Context toàn cục của ứng dụng client",
    files: [
      { name: "AppContext.java", path: "client/.../app/AppContext.java", meaning: "Singleton lưu trạng thái toàn cục: currentUser (UserSession), token (String), socketClient (SocketClient). Mọi service/controller truy cập AppContext.getToken() để gắn vào request. static fields — tồn tại suốt vòng đời app. clear() khi logout." },
      { name: "UserSession.java", path: "client/.../app/UserSession.java", meaning: "Record immutable: {userId, username, role}. Lưu thông tin user đang đăng nhập. SidebarController dùng role để ẩn/hiện menu item. TopBarController hiện username. Immutable vì thông tin session không thay đổi sau login." },
      { name: "ClientConfig.java", path: "client/.../app/ClientConfig.java", meaning: "Đọc config từ client/src/main/resources/config.properties: server.host, server.port, reconnect.interval... Tương tự AppProperties bên server nhưng cho phía client." },
    ]
  },
  {
    label: "📁 client / controller", mod: "client",
    desc: "JavaFX Controllers — xử lý sự kiện UI, không chứa business logic",
    files: [
      { name: "LoginController.java", path: "client/.../controller/LoginController.java", meaning: "@FXML inject TextField/PasswordField/Button từ LoginView.fxml. handleLogin(): validate input → clientAuthService.login(user, pass, callback). onLoginResult(): callback chạy trên UI thread — lưu session vào AppContext → SceneManager.navigateTo('AppShell')." },
      { name: "AppShellController.java", path: "client/.../controller/AppShellController.java", meaning: "Controller cho AppShell.fxml — màn hình khung chứa Sidebar + TopBar + content area. loadContent(viewName): dùng FxmlLoader để load view vào content area (BorderPane center). Sidebar.fxml và TopBar.fxml được include như fx:include trong AppShell.fxml." },
      { name: "LiveBiddingController.java", path: "client/.../controller/LiveBiddingController.java", meaning: "Controller phức tạp nhất phía client. initialize(): load auction detail + subscribe. handlePlaceBid(): gọi clientBidService. onBidUpdate(event): Platform.runLater() → update Label giá, thêm BidHistoryViewModel vào ObservableList, thêm XYChart.Data vào priceSeries LineChart. onAuctionClosed(): disable bid, hiện winner." },
      { name: "AuctionDetailController.java", path: "client/.../controller/AuctionDetailController.java", meaning: "Hiển thị chi tiết auction và nút 'Tham gia đấu giá'. Khi load: GET_AUCTION_DETAIL → populate AuctionDetailViewModel. Nút 'Bid' → navigate sang LiveBiddingView với auctionId. Nút 'Subscribe' để nhận BID_UPDATE mà không cần vào màn hình live." },
      { name: "AuctionListController.java", path: "client/.../controller/AuctionListController.java", meaning: "Hiển thị danh sách auction trong FlowPane/GridPane. GET_AUCTIONS → tạo AuctionCard cho mỗi AuctionSummaryDto. Nhận BID_UPDATE từ ServerEventDispatcher để cập nhật giá card mà không cần reload trang." },
      { name: "SellerCenterController.java", path: "client/.../controller/SellerCenterController.java", meaning: "Màn hình quản lý của Seller: danh sách item và auction của mình. Nút 'Tạo phiên' → navigate CreateAuctionView. Nút 'Chỉnh sửa' → EditAuctionView. Nút 'Hủy' → gửi CANCEL_AUCTION. Hiển thị trạng thái realtime của auction đang chạy." },
      { name: "AdminPanelController.java", path: "client/.../controller/AdminPanelController.java", meaning: "Màn hình admin: TabPane với tab Users và tab Auctions. Users tab: TableView với ADMIN_GET_USERS, nút Lock/Unlock. Auctions tab: TableView với ADMIN_GET_AUCTIONS, nút Cancel. Chỉ visible khi role=ADMIN." },
    ]
  },
  {
    label: "📁 client / viewmodel", mod: "client",
    desc: "ViewModel — data đã format sẵn để bind vào UI, tách biệt DTO với UI logic",
    files: [
      { name: "AuctionCardViewModel.java", path: "client/.../viewmodel/AuctionCardViewModel.java", meaning: "Bọc AuctionSummaryDto và expose JavaFX Properties: StringProperty itemName, StringProperty formattedPrice, StringProperty statusText, StringProperty timeLeft. AuctionCard.fxml bind trực tiếp vào properties này. Khi property thay đổi, UI tự cập nhật (data binding)." },
      { name: "BidHistoryViewModel.java", path: "client/.../viewmodel/BidHistoryViewModel.java", meaning: "Mỗi row trong TableView lịch sử bid: {rank, username, formattedAmount, formattedTime}. LiveBiddingController thêm vào ObservableList khi nhận BidUpdateEvent. TableView tự cập nhật vì ObservableList notify listener khi thay đổi." },
      { name: "AuctionDetailViewModel.java", path: "client/.../viewmodel/AuctionDetailViewModel.java", meaning: "Bọc AuctionDetailResponse: {title, description, currentPriceText, sellerName, statusBadgeText, statusColor, canBid, isWinning}. canBid=false nếu user là seller hoặc auction không RUNNING. AuctionDetailController populate từ đây." },
      { name: "DashboardStatViewModel.java", path: "client/.../viewmodel/DashboardStatViewModel.java", meaning: "Data cho StatCard: {label, value, icon, trend, trendColor}. DashboardController tạo danh sách StatCardViewModel từ DashboardSummaryDto. StatCard.fxml hiển thị." },
      { name: "MarketFeedViewModel.java", path: "client/.../viewmodel/MarketFeedViewModel.java", meaning: "Feed thị trường trên Dashboard: {auctionId, title, currentPrice, timeLeft, activityLevel}. activityLevel = số bid trong 10 phút gần nhất → hiển thị badge 'HOT' hoặc 'TRENDING'." },
    ]
  },
  {
    label: "📁 client / component", mod: "client",
    desc: "Custom JavaFX components — tái sử dụng trên nhiều màn hình",
    files: [
      { name: "AuctionCard.java", path: "client/.../component/AuctionCard.java", meaning: "Custom Node kết hợp AuctionCard.fxml + AuctionCardViewModel. Extends VBox (hoặc HBox). Hiển thị: ảnh sản phẩm, tên, giá, trạng thái, thời gian còn lại. AuctionListController tạo danh sách AuctionCard và thêm vào FlowPane." },
      { name: "StatCard.java", path: "client/.../component/StatCard.java", meaning: "Card hiển thị số liệu thống kê: icon + label + value + trend arrow. Dùng trên DashboardView. Nhận DashboardStatViewModel để populate. -fx-effect: dropshadow tạo shadow card." },
      { name: "StatusBadge.java", path: "client/.../component/StatusBadge.java", meaning: "Label có màu nền theo AuctionStatus: RUNNING=xanh, FINISHED=xám, OPEN=vàng, CANCELED=đỏ. Tái sử dụng trên AuctionCard, AuctionDetail, SellerCenter. setValue(status) → đổi text và màu." },
      { name: "Toast.java", path: "client/.../component/Toast.java", meaning: "Popup thông báo tạm thời — tự biến mất sau 3 giây. show(parent, message, type): tạo Label với animation FadeIn → hiển thị 3s → FadeOut → remove. Type: SUCCESS (xanh), ERROR (đỏ), INFO (xanh dương). Khác với AlertUtil.showError() (cần click OK)." },
      { name: "ConfirmDialog.java", path: "client/.../component/ConfirmDialog.java", meaning: "Dialog xác nhận: hiện khi user click 'Hủy phiên đấu giá' hoặc 'Xóa sản phẩm'. show(title, message): trả Optional<ButtonType>. Chỉ thực hiện action khi user click OK — tránh thao tác nhầm." },
    ]
  },
  {
    label: "📁 client / util", mod: "client",
    desc: "Utility — helper dùng nhiều nơi",
    files: [
      { name: "SceneManager.java", path: "client/.../util/SceneManager.java", meaning: "Quản lý chuyển màn hình. init(Stage): lưu ref primaryStage. navigateTo(viewName): FxmlLoader.load(viewName+'.fxml') → tạo Scene → stage.setScene(). Thêm CSS. navigate không reload AppShell — chỉ thay content area bên trong." },
      { name: "FxmlLoader.java", path: "client/.../util/FxmlLoader.java", meaning: "Wrapper cho FXMLLoader: load(fxmlName) tìm file trong /fxml/ và nạp. Trả Parent (root node). Nếu file không tìm thấy → throw RuntimeException có message rõ ràng. Cache FXML đã load để nhanh hơn (optional)." },
      { name: "FormatUtil.java", path: "client/.../util/FormatUtil.java", meaning: "Format data để hiển thị: money(BigDecimal) → '1.500.000 đ' với NumberFormat.getCurrencyInstance(). Truncate(String, int) cắt text dài thêm '...'. Tập trung format logic để thay đổi format ở 1 chỗ, không tìm khắp codebase." },
      { name: "TimeFormatter.java", path: "client/.../util/TimeFormatter.java", meaning: "Format LocalDateTime: toDisplay(dt) → 'HH:mm dd/MM/yyyy'. toCountdown(endTime, now) → '2h 30m 15s' hoặc 'Đã kết thúc'. LiveBiddingController dùng để update countdownLabel mỗi giây bằng Timeline JavaFX." },
      { name: "AlertUtil.java", path: "client/.../util/AlertUtil.java", meaning: "Wrapper cho JavaFX Alert: showError(msg), showInfo(msg), showConfirm(title, msg). Chuẩn hóa style alert theo app.css. Dùng khi cần user click xác nhận (khác Toast tự biến mất)." },
      { name: "ImageUtil.java", path: "client/.../util/ImageUtil.java", meaning: "Load ảnh từ resources hoặc URL: loadImage(path). Nếu path null hoặc lỗi → trả placeholder-item.png. Dùng trong AuctionCard và AuctionDetail để hiển thị ảnh sản phẩm." },
    ]
  },
];

// ─── FLOWS ────────────────────────────────────────────────────────────────────
const FLOWS = [
  {
    id: "startup", label: "🚀 Khởi Động", color: "#6366f1",
    title: "Luồng Khởi Động — Server & Client",
    subtitle: "Từ lệnh java -jar đến khi sẵn sàng nhận kết nối",
    steps: [
      {
        side: "server", icon: "⚙️", highlight: false,
        component: "ServerMain.java",
        path: "server/src/main/java/com/auction/server/ServerMain.java",
        fileMeaning: "Điểm vào duy nhất của toàn bộ Server. JVM tìm phương thức public static void main(String[] args) ở đây để bắt đầu thực thi. Nếu không có file này thì không khởi động được server.",
        action: "Gọi lần lượt: Config → Database → Schema → Scheduler → SocketServer",
        lines: [
          { code: "public class ServerMain {", note: "Class chứa điểm vào — tên không bắt buộc là ServerMain nhưng phải có main()" },
          { code: "  public static void main(String[] args) {", note: "JVM tìm đúng chữ ký này: public, static, void, tham số String[]" },
          { code: "    AppProperties config = new AppProperties();", note: "→ GỌI AppProperties.java: đọc application.properties (port, db path, timeout...)" },
          { code: "    Database.getInstance().initialize();", note: "→ GỌI Database.java (Singleton): tạo connection SQLite + bật WAL + bật FK" },
          { code: "    SchemaInitializer.run();", note: "→ GỌI schema.sql: CREATE TABLE IF NOT EXISTS... + seed.sql: INSERT data mẫu" },
          { code: "    BroadcastService broadcast = new BroadcastService();", note: "→ GỌI BroadcastService.java: Observer Subject quản lý realtime event" },
          { code: "    AuctionService auctionService = new AuctionService(...);", note: "→ GỌI AuctionService.java: logic vòng đời auction" },
          { code: "    new AuctionScheduler(auctionService, broadcast).start();", note: "→ GỌI AuctionScheduler.java: ScheduledExecutorService 5s/lần" },
          { code: "    new SocketServer(config.getPort(), router).start();", note: "→ GỌI SocketServer.java: mở TCP port 8080, chờ client kết nối" },
          { code: "    LoggerUtil.info('Server started on port ' + config.getPort());", note: "→ GỌI LoggerUtil.java: log ra console với timestamp" },
          { code: "  }", note: "" },
          { code: "}", note: "" },
        ],
        links: [
          { from: "ServerMain", line: "new AppProperties()", to: "config/AppProperties.java", why: "Đọc cấu hình từ application.properties" },
          { from: "ServerMain", line: "Database.getInstance()", to: "dao/Database.java", why: "Khởi tạo SQLite Singleton connection" },
          { from: "ServerMain", line: "new AuctionScheduler(...).start()", to: "scheduler/AuctionScheduler.java", why: "Bật cron job tự động quản lý trạng thái auction" },
          { from: "ServerMain", line: "new SocketServer(...).start()", to: "socket/SocketServer.java", why: "Mở cổng 8080 nhận kết nối TCP" },
        ]
      },
      {
        side: "server", icon: "🗄️", highlight: false,
        component: "Database.java (Singleton Pattern)",
        path: "server/src/main/java/com/auction/server/dao/Database.java",
        fileMeaning: "Quản lý duy nhất 1 connection JDBC đến SQLite. Singleton Pattern đảm bảo toàn server dùng chung 1 connection pool, tránh mở quá nhiều connection đến SQLite (SQLite không chịu được nhiều writer đồng thời).",
        action: "private constructor → static instance → synchronized getInstance() → bật WAL/FK/timeout",
        lines: [
          { code: "public class Database {", note: "Singleton: 1 instance duy nhất trong toàn JVM" },
          { code: "  private static Database instance;     // biến static: thuộc class, không thuộc object", note: "null ban đầu" },
          { code: "  private Connection connection;        // kết nối JDBC đến SQLite", note: "java.sql.Connection — đại diện kết nối DB" },
          { code: "", note: "" },
          { code: "  private Database() {                 // private constructor!", note: "Khóa: bên ngoài không new Database() được" },
          { code: "    String url = 'jdbc:sqlite:' + config.getDbPath();", note: "→ GỌI AppProperties.java để lấy đường dẫn file .db" },
          { code: "    connection = DriverManager.getConnection(url);", note: "Tạo hoặc mở file SQLite — trả Connection" },
          { code: "    Statement st = connection.createStatement();", note: "Statement để thực thi câu SQL đơn giản" },
          { code: "    st.execute('PRAGMA journal_mode=WAL');", note: "WAL mode: readers không block writer — đọc song song an toàn" },
          { code: "    st.execute('PRAGMA foreign_keys=ON');", note: "SQLite mặc định TẮT foreign key — phải bật thủ công!" },
          { code: "    st.execute('PRAGMA busy_timeout=5000');", note: "Chờ 5000ms nếu DB đang bị lock trước khi throw error" },
          { code: "  }", note: "" },
          { code: "", note: "" },
          { code: "  public static synchronized Database getInstance() {", note: "synchronized: thread-safe khi nhiều thread gọi cùng lúc lần đầu" },
          { code: "    if (instance == null) instance = new Database();", note: "Tạo duy nhất 1 lần — lần sau trả instance cũ" },
          { code: "    return instance;", note: "→ ĐƯỢC GỌI bởi mọi DAO: SQLiteUserDao, SQLiteAuctionDao..." },
          { code: "  }", note: "" },
          { code: "  public Connection getConnection() { return connection; }", note: "DAO dùng để tạo PreparedStatement" },
          { code: "}", note: "" },
        ],
        links: [
          { from: "Database.java", line: "Database.getInstance()", to: "Mọi SQLiteXxxDao.java", why: "Tất cả DAO gọi Database.getInstance().getConnection() để thực thi SQL" },
          { from: "Database.java", line: "DriverManager.getConnection('jdbc:sqlite:...')", to: "auction.db (file SQLite)", why: "Tạo hoặc mở file database SQLite trên disk" },
        ]
      },
      {
        side: "server", icon: "🔌", highlight: false,
        component: "SocketServer.java → ClientHandler.java → ClientSession.java",
        path: "server/src/main/java/com/auction/server/socket/SocketServer.java",
        fileMeaning: "SocketServer mở TCP port và tạo thread mới cho mỗi client. ClientHandler chạy trên thread đó, đọc/ghi JSON. ClientSession bọc socket và lưu metadata user (userId, role) sau khi xác thực.",
        action: "accept() → new Thread(ClientHandler) → vòng lặp đọc JSON → route → ghi JSON",
        lines: [
          { code: "// SocketServer.java:", note: "" },
          { code: "ServerSocket serverSocket = new ServerSocket(8080);", note: "Mở TCP port — OS đăng ký cổng này cho process" },
          { code: "while (true) {                 // vòng lặp vô hạn", note: "Không break — server chạy mãi cho đến khi process bị kill" },
          { code: "  Socket socket = serverSocket.accept(); // blocking", note: "Dừng tại đây cho đến khi có client kết nối TCP" },
          { code: "  ClientSession session = new ClientSession(socket);", note: "→ GỌI ClientSession.java: bọc socket, tạo reader/writer" },
          { code: "  ClientHandler handler = new ClientHandler(session, router);", note: "→ GỌI ClientHandler.java: logic xử lý toàn bộ message" },
          { code: "  new Thread(handler, 'Client-' + sessionId).start();", note: "Thread MỚI cho mỗi client — song song hoàn toàn" },
          { code: "}", note: "" },
          { code: "", note: "" },
          { code: "// ClientHandler.java (implements Runnable):", note: "" },
          { code: "public void run() {", note: "JVM gọi run() khi thread.start() được gọi" },
          { code: "  String line;", note: "" },
          { code: "  while ((line = reader.readLine()) != null) {", note: "readLine() đọc đến ký tự '\\n' — null khi client ngắt kết nối" },
          { code: "    try {", note: "Bắt exception để 1 request lỗi không crash cả thread" },
          { code: "      Request<?> req = JsonMapper.fromJson(line, Request.class);", note: "→ GỌI JsonMapper.java: parse chuỗi JSON → Request object" },
          { code: "      Response<?> res = router.route(req, session);", note: "→ GỌI RequestRouter.java: điều hướng đến controller" },
          { code: "      writer.write(JsonMapper.toJson(res) + '\\n');", note: "Serialize response + thêm newline delimiter" },
          { code: "      writer.flush();", note: "Bắt buộc! BufferedWriter tích lại buffer — flush() mới gửi đi" },
          { code: "    } catch (AuctionException e) {", note: "Base exception của hệ thống — bắt tất cả custom exception" },
          { code: "      writer.write(JsonMapper.toJson(ResponseFactory.error(e)) + '\\n');", note: "→ GỌI ResponseFactory.java: tạo error response chuẩn" },
          { code: "      writer.flush();", note: "" },
          { code: "    }", note: "" },
          { code: "  }", note: "Client ngắt kết nối → readLine() trả null → thoát vòng lặp → thread kết thúc" },
          { code: "}", note: "" },
        ],
        links: [
          { from: "SocketServer.java", line: "new Thread(ClientHandler)", to: "ClientHandler.java", why: "Tạo thread riêng xử lý client mới" },
          { from: "ClientHandler.java", line: "JsonMapper.fromJson(line)", to: "util/JsonMapper.java", why: "Parse JSON string → Request Java object" },
          { from: "ClientHandler.java", line: "router.route(req, session)", to: "socket/RequestRouter.java", why: "Điều hướng đến Controller phù hợp" },
          { from: "ClientHandler.java", line: "ResponseFactory.error(e)", to: "util/ResponseFactory.java", why: "Tạo error response khi có exception" },
        ]
      },
      {
        side: "client", icon: "🖥️", highlight: false,
        component: "ClientMain.java → AppContext.java → SceneManager.java → SocketClient.java",
        path: "client/src/main/java/com/auction/client/ClientMain.java",
        fileMeaning: "ClientMain là điểm vào JavaFX application. Khởi tạo AppContext (bộ nhớ toàn cục), SceneManager (quản lý màn hình), SocketClient (kết nối TCP), rồi hiển thị màn hình Login.",
        action: "launch() → start(Stage) → init context + socket → navigate Login",
        lines: [
          { code: "public class ClientMain extends Application {", note: "extends Application: đây là JavaFX app — có vòng đời init→start→stop" },
          { code: "  @Override", note: "" },
          { code: "  public void start(Stage primaryStage) throws Exception {", note: "JavaFX tự gọi start() sau init(). Stage = cửa sổ OS" },
          { code: "    AppContext.init();", note: "→ GỌI AppContext.java: tạo context rỗng (chưa có user/token)" },
          { code: "    SceneManager.init(primaryStage);", note: "→ GỌI SceneManager.java: lưu ref đến window để sau navigate" },
          { code: "    ClientConfig config = new ClientConfig();", note: "→ GỌI ClientConfig.java: đọc config.properties (host, port)" },
          { code: "    SocketClient socketClient = new SocketClient(config.getHost(), config.getPort());", note: "→ GỌI SocketClient.java: tạo object (chưa kết nối)" },
          { code: "    socketClient.connect();", note: "Thực hiện TCP handshake đến server — mở BufferedReader/Writer" },
          { code: "    AppContext.setSocketClient(socketClient);", note: "Lưu vào context — mọi service sau dùng AppContext.getSocketClient()" },
          { code: "    MessageListener listener = new MessageListener(socketClient, dispatcher);", note: "→ GỌI MessageListener.java: object đọc tin nhắn từ server" },
          { code: "    new Thread(listener, 'MessageListener').start();", note: "Background thread — KHÔNG PHẢI UI thread!" },
          { code: "    SceneManager.navigateTo('LoginView');", note: "→ GỌI SceneManager → FxmlLoader → LoginView.fxml → stage.setScene()" },
          { code: "    primaryStage.setTitle('AuctionPro');", note: "Tiêu đề thanh title bar của cửa sổ" },
          { code: "    primaryStage.show();", note: "Hiện cửa sổ ra màn hình — trước đó đã tạo nhưng ẩn" },
          { code: "  }", note: "" },
          { code: "  public static void main(String[] args) { launch(args); }", note: "launch() khởi động JavaFX event loop — gọi init() rồi start()" },
          { code: "}", note: "" },
        ],
        links: [
          { from: "ClientMain.java", line: "AppContext.init()", to: "app/AppContext.java", why: "Khởi tạo bộ nhớ toàn cục của app" },
          { from: "ClientMain.java", line: "socketClient.connect()", to: "network/SocketClient.java", why: "Mở kết nối TCP đến server:8080" },
          { from: "ClientMain.java", line: "new Thread(listener).start()", to: "network/MessageListener.java", why: "Background thread đọc tin nhắn từ server liên tục" },
          { from: "ClientMain.java", line: "SceneManager.navigateTo('LoginView')", to: "util/SceneManager.java → fxml/LoginView.fxml", why: "Hiển thị màn hình đăng nhập đầu tiên" },
        ]
      },
    ]
  },
  {
    id: "login", label: "🔐 Đăng Nhập", color: "#0891b2",
    title: "Luồng Đăng Nhập",
    subtitle: "Click Login → JSON qua TCP → verify bcrypt → token → Dashboard",
    steps: [
      {
        side: "client", icon: "📝", highlight: false,
        component: "LoginView.fxml + LoginController.java",
        path: "client/src/main/resources/fxml/LoginView.fxml",
        fileMeaning: "LoginView.fxml khai báo UI bằng XML — TextField, PasswordField, Button, Label lỗi. LoginController.java nhận sự kiện click, validate phía client (trống?), rồi gọi ClientAuthService để gửi request.",
        action: "FXML inject @FXML fields → click nút → validate → gọi ClientAuthService",
        lines: [
          { code: "<!-- LoginView.fxml -->", note: "File XML khai báo UI — không phải Java code" },
          { code: "<VBox fx:controller='...LoginController'", note: "Khai báo Controller của màn hình này — FXML tự inject" },
          { code: "     styleClass='login-container'>", note: "→ GỌI login.css: .login-container { padding: 40px... }" },
          { code: "  <TextField fx:id='usernameField'", note: "fx:id='usernameField' → @FXML TextField usernameField trong Controller" },
          { code: "             promptText='Tên đăng nhập'/>", note: "Placeholder text khi trống — không phải giá trị thật" },
          { code: "  <PasswordField fx:id='passwordField'", note: "PasswordField: hiện *** thay vì ký tự — an toàn hơn TextField" },
          { code: "                 promptText='Mật khẩu'/>", note: "" },
          { code: "  <Label fx:id='errorLabel'", note: "Hiển thị lỗi — ẩn lúc đầu, hiện khi login sai" },
          { code: "         styleClass='error-text' visible='false'/>", note: "visible='false': ẩn — thay bằng setVisible(true) khi có lỗi" },
          { code: "  <Button text='Đăng nhập'", note: "" },
          { code: "          onAction='#handleLogin'/>", note: "Click → gọi handleLogin() trong LoginController" },
          { code: "</VBox>", note: "" },
          { code: "", note: "" },
          { code: "// LoginController.java:", note: "" },
          { code: "@FXML private TextField usernameField;", note: "JavaFX tự inject từ FXML — phải trùng fx:id" },
          { code: "@FXML private PasswordField passwordField;", note: "" },
          { code: "@FXML private Label errorLabel;", note: "" },
          { code: "private final ClientAuthService authService = new ClientAuthService();", note: "→ GỌI ClientAuthService.java: xử lý gọi server" },
          { code: "", note: "" },
          { code: "@FXML void handleLogin() {", note: "JavaFX gọi method này khi click nút Đăng nhập" },
          { code: "  String username = usernameField.getText().trim();", note: "trim() bỏ khoảng trắng đầu/cuối" },
          { code: "  String password = passwordField.getText();", note: "KHÔNG trim password — khoảng trắng có thể là ý muốn" },
          { code: "  if (username.isEmpty() || password.isEmpty()) {", note: "Validate phía client trước — tránh gửi request thừa" },
          { code: "    showError('Vui lòng nhập đầy đủ thông tin');", note: "errorLabel.setVisible(true); errorLabel.setText(...)" },
          { code: "    return;", note: "Dừng lại, không gọi service" },
          { code: "  }", note: "" },
          { code: "  loginButton.setDisable(true);   // tránh click 2 lần", note: "Disable nút khi đang chờ server trả lời" },
          { code: "  authService.login(username, password, this::onLoginResult);", note: "→ GỌI ClientAuthService.login() với callback" },
          { code: "}", note: "" },
          { code: "", note: "" },
          { code: "private void onLoginResult(LoginResponse res) {", note: "Callback chạy trên UI thread (nhờ Platform.runLater trong service)" },
          { code: "  loginButton.setDisable(false);  // bật lại nút", note: "" },
          { code: "  if (!res.isSuccess()) {", note: "Login thất bại" },
          { code: "    showError(res.getMessage());", note: "Hiện thông báo lỗi từ server (sai pass, không tồn tại...)" },
          { code: "    return;", note: "" },
          { code: "  }", note: "" },
          { code: "  AppContext.setToken(res.getToken());", note: "→ GỌI AppContext.java: lưu token dùng cho mọi request sau" },
          { code: "  AppContext.setCurrentUser(new UserSession(res));", note: "→ GỌI UserSession.java: lưu userId, username, role" },
          { code: "  SceneManager.navigateTo('AppShell');", note: "→ GỌI SceneManager.java → AppShell.fxml → AppShellController" },
          { code: "}", note: "" },
        ],
        links: [
          { from: "LoginView.fxml", line: "fx:controller='...LoginController'", to: "LoginController.java", why: "FXML khai báo controller xử lý sự kiện của màn hình" },
          { from: "LoginController.java", line: "authService.login(..., callback)", to: "ClientAuthService.java", why: "Ủy thác logic gọi server — Controller không biết gì về socket" },
          { from: "LoginController.java", line: "AppContext.setToken()", to: "AppContext.java", why: "Lưu token toàn cục sau khi login thành công" },
          { from: "LoginController.java", line: "SceneManager.navigateTo('AppShell')", to: "SceneManager.java → AppShell.fxml", why: "Chuyển sang màn hình chính" },
        ]
      },
      {
        side: "client", icon: "📦", highlight: false,
        component: "ClientAuthService.java → LoginRequest.java → Request.java → SocketClient.java",
        path: "client/src/main/java/com/auction/client/service/ClientAuthService.java",
        fileMeaning: "ClientAuthService đóng gói toàn bộ logic gọi server cho auth. Tạo DTO từ module common, bọc vào Request wrapper, đăng ký callback để nhận response, rồi gửi qua SocketClient. Controller không biết gì về socket hay JSON.",
        action: "Tạo LoginRequest → bọc vào Request<T> → đăng ký callback → gửi TCP",
        lines: [
          { code: "public class ClientAuthService {", note: "" },
          { code: "  private final SocketClient socket = AppContext.getSocketClient();", note: "Lấy socket từ context — đã kết nối từ ClientMain" },
          { code: "  private final PendingRequestRegistry pending = AppContext.getPendingRegistry();", note: "→ GỌI PendingRequestRegistry.java: quản lý callback chờ response" },
          { code: "", note: "" },
          { code: "  public void login(String username, String password,", note: "→ ĐƯỢC GỌI bởi LoginController.handleLogin()" },
          { code: "                   Consumer<LoginResponse> callback) {", note: "callback: hàm lambda/method reference được gọi khi có response" },
          { code: "    // Bước 1: Tạo DTO", note: "" },
          { code: "    LoginRequest dto = new LoginRequest(username, password);", note: "→ GỌI LoginRequest.java (common): POJO thuần dữ liệu, không có logic" },
          { code: "", note: "" },
          { code: "    // Bước 2: Bọc vào Request wrapper", note: "" },
          { code: "    Request<LoginRequest> req = Request.of(MessageType.LOGIN, dto);", note: "→ GỌI Request.java + MessageType.java (common module)" },
          { code: "    req.setRequestId(UUID.randomUUID().toString());", note: "UUID: chuỗi 36 ký tự random — dùng để ghép response về đúng callback" },
          { code: "    // token = null vì đây là LOGIN — chưa có token", note: "" },
          { code: "", note: "" },
          { code: "    // Bước 3: Đăng ký callback chờ response", note: "" },
          { code: "    pending.register(req.getRequestId(), rawResponse -> {", note: "→ GỌI PendingRequestRegistry.java: lưu Map<requestId, callback>" },
          { code: "      LoginResponse res = JsonMapper.parse(", note: "→ GỌI JsonMapper.java: parse field 'data' của Response" },
          { code: "        rawResponse.getData(), LoginResponse.class);", note: "→ GỌI LoginResponse.java (common): tạo typed object" },
          { code: "      Platform.runLater(() -> callback.accept(res));", note: "⚠️ BẮT BUỘC: đẩy về JavaFX UI Thread trước khi chạm UI" },
          { code: "    });", note: "" },
          { code: "", note: "" },
          { code: "    // Bước 4: Gửi qua socket", note: "" },
          { code: "    socket.send(req);", note: "→ GỌI SocketClient.java: JsonMapper.toJson(req)+'\\n' → writer.write() → flush()" },
          { code: "  }", note: "" },
          { code: "}", note: "" },
        ],
        links: [
          { from: "ClientAuthService.java", line: "new LoginRequest(username, password)", to: "common/.../dto/auth/LoginRequest.java", why: "DTO từ module common — server cũng dùng class này để deserialize" },
          { from: "ClientAuthService.java", line: "Request.of(MessageType.LOGIN, dto)", to: "common/.../protocol/Request.java + MessageType.java", why: "Bọc DTO vào Request wrapper có type, requestId, token" },
          { from: "ClientAuthService.java", line: "pending.register(requestId, callback)", to: "network/PendingRequestRegistry.java", why: "Lưu callback để khi response về biết gọi hàm nào" },
          { from: "ClientAuthService.java", line: "socket.send(req)", to: "network/SocketClient.java", why: "Serialize JSON + gửi qua TCP" },
        ]
      },
      {
        side: "server", icon: "🔒", highlight: false,
        component: "RequestRouter.java → PermissionChecker.java → AuthController.java → AuthService.java",
        path: "server/src/main/java/com/auction/server/socket/RequestRouter.java",
        fileMeaning: "RequestRouter là trung tâm điều phối. Đọc MessageType → kiểm tra quyền (trừ public endpoint) → gọi đúng Controller. AuthController nhận và gọi AuthService. AuthService có toàn bộ business logic xác thực.",
        action: "route() → isPublic? → PermissionChecker → switch(type) → Controller → Service",
        lines: [
          { code: "// RequestRouter.java:", note: "" },
          { code: "public Response<?> route(Request<?> req, ClientSession session) {", note: "→ ĐƯỢC GỌI bởi ClientHandler sau khi parse JSON" },
          { code: "  if (!isPublicEndpoint(req.getType())) {", note: "LOGIN và REGISTER là public — không cần token" },
          { code: "    permissionChecker.check(req.getToken(), session);", note: "→ GỌI PermissionChecker: verify token, set userId+role vào session" },
          { code: "  }                   // ném AuthenticationException nếu token sai", note: "" },
          { code: "", note: "" },
          { code: "  return switch (req.getType()) {", note: "switch expression — Java 14+" },
          { code: "    case LOGIN    -> authController.login(req);", note: "→ GỌI AuthController.java" },
          { code: "    case REGISTER -> authController.register(req);", note: "→ GỌI AuthController.java" },
          { code: "    case PLACE_BID-> bidController.placeBid(req, session);", note: "→ GỌI BidController.java" },
          { code: "    case GET_AUCTIONS -> auctionController.list(req);", note: "→ GỌI AuctionController.java" },
          { code: "    case SUBSCRIBE_AUCTION -> auctionController.subscribe(req, session);", note: "Đăng ký nhận realtime BID_UPDATE" },
          { code: "    case ADMIN_LOCK_USER -> adminController.lockUser(req, session);", note: "→ GỌI AdminController — cần role ADMIN" },
          { code: "    default -> ResponseFactory.error('Unknown type: ' + req.getType());", note: "→ GỌI ResponseFactory.java: tạo error response" },
          { code: "  };", note: "" },
          { code: "}", note: "" },
          { code: "", note: "" },
          { code: "// AuthService.java — hàm login():", note: "" },
          { code: "public LoginResponse login(LoginRequest req) {", note: "→ ĐƯỢC GỌI bởi AuthController.login()" },
          { code: "  // Bước 1: Tìm user trong database", note: "" },
          { code: "  User user = userDao.findByUsername(req.getUsername())", note: "→ GỌI SQLiteUserDao: SELECT * FROM users WHERE username=?" },
          { code: "    .orElseThrow(() -> new AuthenticationException('User not found'));", note: "Optional.orElseThrow() — ném exception nếu không tìm thấy" },
          { code: "", note: "" },
          { code: "  // Bước 2: Kiểm tra account có bị lock không", note: "" },
          { code: "  if (!user.isActive())", note: "active=0 trong DB → bị admin lock" },
          { code: "    throw new AuthorizationException('Account is locked');", note: "→ GỌI AuthorizationException.java (common)" },
          { code: "", note: "" },
          { code: "  // Bước 3: Verify password bằng BCrypt", note: "" },
          { code: "  if (!passwordHasher.verify(req.getPassword(), user.getPasswordHash()))", note: "→ GỌI PasswordHasher.java: BCrypt.checkpw(raw, hash)" },
          { code: "    throw new AuthenticationException('Wrong password');", note: "Không trả false — ném exception để catch tập trung" },
          { code: "", note: "" },
          { code: "  // Bước 4: Tạo session token", note: "" },
          { code: "  String token = sessionManager.createSession(user.getId(), user.getRole());", note: "→ GỌI SessionManager: UUID token → lưu ConcurrentHashMap" },
          { code: "  return new LoginResponse(token, user.getRole(), user.getId(), user.getUsername());", note: "→ GỌI LoginResponse.java (common): DTO trả về client" },
          { code: "}", note: "" },
        ],
        links: [
          { from: "RequestRouter.java", line: "permissionChecker.check(token, session)", to: "security/PermissionChecker.java → SessionManager.java", why: "Xác thực token cho mọi request (trừ public)" },
          { from: "RequestRouter.java", line: "authController.login(req)", to: "controller/AuthController.java", why: "Router điều hướng LOGIN đến AuthController" },
          { from: "AuthService.java", line: "userDao.findByUsername()", to: "dao/sqlite/SQLiteUserDao.java", why: "Truy vấn bảng users tìm theo username" },
          { from: "AuthService.java", line: "passwordHasher.verify(raw, hash)", to: "security/PasswordHasher.java", why: "BCrypt verify password nhập với hash lưu DB" },
          { from: "AuthService.java", line: "sessionManager.createSession()", to: "security/SessionManager.java", why: "Tạo UUID token + lưu vào Singleton map" },
        ]
      },
    ]
  },
  {
    id: "bid", label: "🔨 Đặt Giá", color: "#dc2626",
    title: "Luồng Đặt Giá — placeBid()",
    subtitle: "Concurrency + Optimistic Lock + Observer Realtime — phần quan trọng nhất",
    steps: [
      {
        side: "client", icon: "💰", highlight: false,
        component: "LiveBiddingView.fxml + LiveBiddingController.java",
        path: "client/src/main/resources/fxml/LiveBiddingView.fxml",
        fileMeaning: "Màn hình đấu giá trực tiếp — giao diện phức tạp nhất phía client. Có: Label giá hiện tại, countdown timer, LineChart lịch sử giá, TableView lịch sử bid, TextField nhập giá, nút Đặt giá. Controller nhận realtime update từ server qua ServerEventDispatcher.",
        action: "handlePlaceBid() → validate → ClientBidService → onBidUpdate() cập nhật 3 UI element",
        lines: [
          { code: "// LiveBiddingController.java:", note: "" },
          { code: "@FXML private Label currentPriceLabel;     // Giá hiện tại lớn ở giữa", note: "Cập nhật mỗi khi nhận BidUpdateEvent" },
          { code: "@FXML private Label highestBidderLabel;    // Tên người dẫn đầu", note: "" },
          { code: "@FXML private Label countdownLabel;        // Đếm ngược hết giờ", note: "Timeline JavaFX cập nhật mỗi giây" },
          { code: "@FXML private TextField bidAmountField;   // User nhập số tiền", note: "" },
          { code: "@FXML private Button bidButton;            // Nút Đặt giá", note: "Disable khi auction FINISHED hoặc đang chờ server" },
          { code: "@FXML private LineChart<String,Number> priceChart; // Biểu đồ giá", note: "Trục X=thời gian, Y=giá — thêm điểm mỗi khi có bid" },
          { code: "@FXML private TableView<BidHistoryViewModel> bidTable;", note: "→ GỌI BidHistoryViewModel.java: mỗi row là 1 ViewModel" },
          { code: "", note: "" },
          { code: "private final ObservableList<BidHistoryViewModel> bidData", note: "ObservableList: TableView TỰ ĐỘNG cập nhật khi list thay đổi" },
          { code: "  = FXCollections.observableArrayList();", note: "FXCollections tạo ObservableList — list thường không được" },
          { code: "private final XYChart.Series<String,Number> priceSeries = new XYChart.Series<>();", note: "Đường trên LineChart — thêm Data point vào series" },
          { code: "", note: "" },
          { code: "@FXML void handlePlaceBid() {            // click nút", note: "" },
          { code: "  String input = bidAmountField.getText().trim();", note: "" },
          { code: "  if (!ValidationUtils.isPositiveNumber(input)) {", note: "→ GỌI ValidationUtils.java (common): kiểm tra số > 0" },
          { code: "    AlertUtil.showError('Số tiền phải là số dương');", note: "→ GỌI AlertUtil.java: hiện Alert dialog" },
          { code: "    return;", note: "" },
          { code: "  }", note: "" },
          { code: "  BigDecimal amount = new BigDecimal(input);", note: "BigDecimal: chính xác tuyệt đối — double có sai số floating point" },
          { code: "  bidButton.setDisable(true);            // tránh double-click", note: "" },
          { code: "  clientBidService.placeBid(auctionId, amount, this::onBidPlaced);", note: "→ GỌI ClientBidService.java: gửi PLACE_BID request" },
          { code: "}", note: "" },
          { code: "", note: "" },
          { code: "// Được gọi bởi ServerEventDispatcher khi nhận BID_UPDATE:", note: "" },
          { code: "public void onBidUpdate(BidUpdateEvent event) {", note: "Chạy trên background thread — CHƯA ĐƯỢC chạm UI" },
          { code: "  Platform.runLater(() -> {   // ← BẮT BUỘC! đưa về JavaFX UI Thread", note: "Quy tắc cứng của JavaFX: chỉ 1 thread được cập nhật UI" },
          { code: "    // 1. Cập nhật label giá:", note: "" },
          { code: "    currentPriceLabel.setText(FormatUtil.money(event.getAmount()));", note: "→ GỌI FormatUtil.java: format số tiền 'x.xxx.xxx đ'" },
          { code: "    highestBidderLabel.setText(event.getBidderUsername());", note: "" },
          { code: "", note: "" },
          { code: "    // 2. Thêm vào bảng lịch sử bid:", note: "" },
          { code: "    bidData.add(0, new BidHistoryViewModel(event)); // add đầu list", note: "→ GỌI BidHistoryViewModel.java: wrap event thành ViewModel" },
          { code: "    // ObservableList tự notify TableView → UI cập nhật ngay", note: "" },
          { code: "", note: "" },
          { code: "    // 3. Thêm điểm vào LineChart:", note: "" },
          { code: "    String time = TimeFormatter.format(event.getTimestamp());", note: "→ GỌI TimeFormatter.java: 'HH:mm:ss'" },
          { code: "    priceSeries.getData().add(new XYChart.Data<>(time, event.getAmount()));", note: "JavaFX LineChart tự vẽ lại khi thêm Data point" },
          { code: "", note: "" },
          { code: "    // 4. Anti-sniping: cập nhật countdown nếu được gia hạn:", note: "" },
          { code: "    if (event.getNewEndTime() != null) resetCountdown(event.getNewEndTime());", note: "Server gửi newEndTime khi bid trong X giây cuối" },
          { code: "  });", note: "" },
          { code: "}", note: "" },
        ],
        links: [
          { from: "LiveBiddingController.java", line: "clientBidService.placeBid(...)", to: "service/ClientBidService.java", why: "Gọi service để gửi PLACE_BID request đến server" },
          { from: "LiveBiddingController.java", line: "FormatUtil.money(amount)", to: "util/FormatUtil.java", why: "Format BigDecimal thành chuỗi tiền tệ đẹp" },
          { from: "LiveBiddingController.java", line: "new BidHistoryViewModel(event)", to: "viewmodel/BidHistoryViewModel.java", why: "Wrap BidUpdateEvent thành ViewModel để bind vào TableView" },
          { from: "ServerEventDispatcher.java", line: "ctrl.onBidUpdate(event)", to: "LiveBiddingController.java", why: "Dispatcher gọi method này khi nhận BID_UPDATE từ server" },
        ]
      },
      {
        side: "server", icon: "🚦", highlight: true,
        component: "BidService.placeBid() — CRITICAL SECTION với ReentrantLock",
        path: "server/src/main/java/com/auction/server/service/BidService.java",
        fileMeaning: "Trái tim của hệ thống — placeBid() là hàm phức tạp và quan trọng nhất. Chiếm ReentrantLock theo auctionId → đọc auction từ DB → validate 4 điều kiện → anti-sniping → insert bid → update auction (optimistic lock) → broadcast → unlock. Toàn bộ trong try-finally để lock luôn được giải phóng.",
        action: "getLock(auctionId) → lock() → validate → insert → update (version++) → broadcast → unlock()",
        lines: [
          { code: "// BidService.java:", note: "" },
          { code: "public PlaceBidResponse placeBid(long auctionId, long bidderId, BigDecimal amount) {", note: "→ ĐƯỢC GỌI bởi BidController sau khi xác thực token" },
          { code: "  // ═══ BƯỚC 1: Chiếm lock ═══", note: "" },
          { code: "  ReentrantLock lock = lockRegistry.getLock(auctionId);", note: "→ GỌI LockRegistry.java: lấy lock riêng của auctionId này" },
          { code: "  lock.lock(); // ← CHẶN tại đây nếu thread khác đang giữ lock", note: "Thread khác đặt giá cùng auction → blocked tại đây, chờ" },
          { code: "  try {", note: "try-finally: đảm bảo LUÔN unlock dù có exception" },
          { code: "    // ═══ BƯỚC 2: Đọc dữ liệu mới nhất ═══", note: "" },
          { code: "    Auction auction = auctionDao.findById(auctionId)", note: "→ GỌI SQLiteAuctionDao: đọc TRẠNG THÁI MỚI NHẤT từ DB" },
          { code: "      .orElseThrow(() -> new NotFoundException('Auction not found'));", note: "Không cache — phải đọc DB để có currentPrice mới nhất" },
          { code: "    LocalDateTime now = LocalDateTime.now();", note: "" },
          { code: "", note: "" },
          { code: "    // ═══ BƯỚC 3: Validate 4 điều kiện ═══", note: "" },
          { code: "    if (auction.getStatus() != AuctionStatus.RUNNING)", note: "→ GỌI AuctionStatus.java (common enum)" },
          { code: "      throw new AuctionClosedException('Not running');", note: "→ GỌI AuctionClosedException.java (common)" },
          { code: "    if (auction.getSellerId() == bidderId)", note: "Seller không được bid vào auction của mình" },
          { code: "      throw new InvalidBidException('Seller cannot bid own auction');", note: "→ GỌI InvalidBidException.java (common)" },
          { code: "    if (amount.compareTo(auction.getCurrentPrice()) <= 0)", note: "compareTo: BigDecimal không dùng <= trực tiếp" },
          { code: "      throw new InvalidBidException('Must be higher than ' + auction.getCurrentPrice());", note: "" },
          { code: "    if (!ValidationUtils.isPositive(amount))", note: "→ GỌI ValidationUtils.java (common): > 0" },
          { code: "      throw new ValidationException('Amount must be positive');", note: "" },
          { code: "", note: "" },
          { code: "    // ═══ BƯỚC 4: Anti-sniping check ═══", note: "" },
          { code: "    boolean extended = antiSnipingIfNeeded(auction, now);", note: "Nếu bid trong X giây cuối → auction.endTime += Y giây" },
          { code: "", note: "" },
          { code: "    // ═══ BƯỚC 5: Lưu vào DB (trong transaction) ═══", note: "" },
          { code: "    BidTransaction bid = new BidTransaction(auctionId, bidderId, amount, now);", note: "→ GỌI BidTransaction.java (common): tạo record bid" },
          { code: "    txManager.inTransaction(() -> {", note: "→ GỌI TransactionManager.java: atomic — cùng commit hoặc rollback" },
          { code: "      bidDao.insert(bid);", note: "→ GỌI SQLiteBidDao: INSERT INTO bids (auction_id, bidder_id, amount, ...)" },
          { code: "      auctionDao.updateAfterBid(auction); // version++", note: "→ GỌI SQLiteAuctionDao: UPDATE ... WHERE id=? AND version=?" },
          { code: "    });", note: "" },
          { code: "", note: "" },
          { code: "    // ═══ BƯỚC 6: Broadcast đến tất cả subscriber ═══", note: "" },
          { code: "    broadcastService.broadcastBidUpdate(auction, bid, extended);", note: "→ GỌI BroadcastService.java → ClientConnectionRegistry → ClientSession" },
          { code: "", note: "" },
          { code: "    return PlaceBidResponse.accepted(auction, bid, extended);", note: "→ GỌI PlaceBidResponse.java (common): trả cho người đặt giá" },
          { code: "", note: "" },
          { code: "  } finally {", note: "" },
          { code: "    lock.unlock(); // ← LUÔN chạy dù có exception hay không", note: "finally block: thread kế tiếp đang chờ sẽ được vào" },
          { code: "  }", note: "" },
          { code: "}", note: "" },
        ],
        links: [
          { from: "BidService.java", line: "lockRegistry.getLock(auctionId)", to: "concurrency/LockRegistry.java", why: "Lấy ReentrantLock riêng của auction — tránh lock toàn server" },
          { from: "BidService.java", line: "auctionDao.findById()", to: "dao/sqlite/SQLiteAuctionDao.java", why: "Đọc trạng thái auction MỚI NHẤT từ DB trong critical section" },
          { from: "BidService.java", line: "txManager.inTransaction(...)", to: "dao/TransactionManager.java", why: "Bọc INSERT bid + UPDATE auction vào 1 transaction atomic" },
          { from: "BidService.java", line: "broadcastService.broadcastBidUpdate()", to: "service/BroadcastService.java", why: "Gửi BidUpdateEvent đến tất cả client đang xem auction này" },
        ]
      },
      {
        side: "server", icon: "💾", highlight: true,
        component: "TransactionManager.java + SQLiteAuctionDao.java (Optimistic Locking)",
        path: "server/src/main/java/com/auction/server/dao/TransactionManager.java",
        fileMeaning: "TransactionManager bọc nhiều thao tác DB vào 1 ACID transaction. SQLiteAuctionDao.updateAfterBid() dùng Optimistic Locking qua cột version — UPDATE WHERE version=oldVersion. Nếu version đã thay đổi → 0 rows affected → phát hiện conflict → exception.",
        action: "setAutoCommit(false) → INSERT bid → UPDATE auction (WHERE version=?) → commit / rollback",
        lines: [
          { code: "// TransactionManager.java:", note: "" },
          { code: "public <T> T inTransaction(Callable<T> work) {", note: "Generic — work là lambda chứa code DB cần atomic" },
          { code: "  Connection conn = Database.getInstance().getConnection();", note: "→ GỌI Database.java (Singleton)" },
          { code: "  conn.setAutoCommit(false);  // tắt auto-commit", note: "Mặc định SQLite commit sau mỗi statement — phải tắt" },
          { code: "  try {", note: "" },
          { code: "    T result = work.call();   // chạy INSERT bid + UPDATE auction", note: "Cả 2 thao tác trong 1 transaction" },
          { code: "    conn.commit();            // lưu cả 2 cùng lúc", note: "Nếu OK → commit → dữ liệu được lưu vĩnh viễn" },
          { code: "    return result;", note: "" },
          { code: "  } catch (Exception e) {", note: "" },
          { code: "    conn.rollback();          // hoàn tác cả 2 nếu lỗi", note: "Rollback: không có bid không có update — dữ liệu nhất quán" },
          { code: "    throw new DataAccessException(e);", note: "→ GỌI DataAccessException.java (common): wrap SQLException" },
          { code: "  } finally { conn.setAutoCommit(true); }", note: "Bật lại auto-commit cho statement bình thường sau đó" },
          { code: "}", note: "" },
          { code: "", note: "" },
          { code: "// SQLiteAuctionDao.java — updateAfterBid() với OPTIMISTIC LOCKING:", note: "" },
          { code: "public int updateAfterBid(Auction auction) {", note: "→ ĐƯỢC GỌI bởi BidService trong transaction" },
          { code: "  String sql = 'UPDATE auctions'", note: "" },
          { code: "    + ' SET current_price = ?,'", note: "Cập nhật giá mới" },
          { code: "    + '     highest_bidder_id = ?,'", note: "Cập nhật người dẫn đầu" },
          { code: "    + '     end_time = ?,'", note: "Cập nhật endTime (nếu anti-sniping gia hạn)" },
          { code: "    + '     version = version + 1'", note: "Tăng version — TRÁI TIM của Optimistic Locking" },
          { code: "    + ' WHERE id = ?'", note: "" },
          { code: "    + '   AND version = ?'; // ← OPTIMISTIC LOCK CHECK!", note: "Nếu version đã bị thread khác đổi → WHERE false → 0 rows" },
          { code: "  PreparedStatement ps = conn.prepareStatement(sql);", note: "PreparedStatement: tránh SQL Injection" },
          { code: "  ps.setBigDecimal(1, auction.getCurrentPrice());", note: "" },
          { code: "  ps.setLong(2, auction.getHighestBidderId());", note: "" },
          { code: "  ps.setString(3, DateTimeUtils.format(auction.getEndTime()));", note: "→ GỌI DateTimeUtils.java (common)" },
          { code: "  ps.setLong(4, auction.getId());", note: "" },
          { code: "  ps.setInt(5, auction.getVersion());     // version cũ để so sánh", note: "Nếu DB version != auction.version → 0 rows updated" },
          { code: "  int rows = ps.executeUpdate();", note: "" },
          { code: "  if (rows == 0) {", note: "" },
          { code: "    throw new DataAccessException('Optimistic lock conflict!');", note: "Conflict: thread khác đã ghi trước → rollback toàn transaction" },
          { code: "  }", note: "" },
          { code: "  return rows;", note: "" },
          { code: "}", note: "" },
        ],
        links: [
          { from: "TransactionManager.java", line: "Database.getInstance().getConnection()", to: "dao/Database.java", why: "Lấy JDBC Connection từ Singleton" },
          { from: "TransactionManager.java (work)", line: "bidDao.insert(bid)", to: "dao/sqlite/SQLiteBidDao.java", why: "INSERT vào bảng bids trong transaction" },
          { from: "TransactionManager.java (work)", line: "auctionDao.updateAfterBid(auction)", to: "dao/sqlite/SQLiteAuctionDao.java", why: "UPDATE với WHERE version=? — Optimistic Locking" },
          { from: "SQLiteAuctionDao.java", line: "DateTimeUtils.format(endTime)", to: "common/.../util/DateTimeUtils.java", why: "Format LocalDateTime → String để lưu SQLite" },
        ]
      },
      {
        side: "server", icon: "📢", highlight: true,
        component: "BroadcastService.java (Observer) → ClientConnectionRegistry → AuctionObserver",
        path: "server/src/main/java/com/auction/server/service/BroadcastService.java",
        fileMeaning: "Implements Observer Pattern. BroadcastService extends AuctionSubject (Subject). ClientSession implements AuctionObserver (Observer). Khi có bid mới, Subject notify tất cả Observer đang subscribe auction đó qua socket. parallelStream() gửi đồng thời đến nhiều client.",
        action: "Tạo BidUpdateEvent → JsonMapper.toJson() → iterate subscribers → session.send(json)",
        lines: [
          { code: "// BroadcastService.java extends AuctionSubject:", note: "Extends: BroadcastService IS-A AuctionSubject (Observer Pattern)" },
          { code: "public void broadcastBidUpdate(Auction auction, BidTransaction bid, boolean extended) {", note: "→ ĐƯỢC GỌI bởi BidService SAU KHI lưu DB thành công" },
          { code: "  // Tạo event DTO để gửi về client:", note: "" },
          { code: "  String bidderName = userDao.findById(bid.getBidderId())", note: "→ GỌI SQLiteUserDao: lấy username để hiển thị" },
          { code: "    .map(User::getUsername).orElse('Unknown');", note: "Optional.map(): nếu có user thì lấy username, không thì 'Unknown'" },
          { code: "  BidUpdateEvent event = new BidUpdateEvent(", note: "→ GỌI BidUpdateEvent.java (common module)" },
          { code: "    auction.getId(),       // auctionId", note: "" },
          { code: "    bid.getAmount(),       // số tiền bid", note: "" },
          { code: "    bidderName,            // tên người bid", note: "" },
          { code: "    bid.getCreatedAt(),    // thời điểm", note: "" },
          { code: "    extended ? auction.getEndTime() : null); // endTime mới nếu gia hạn", note: "" },
          { code: "", note: "" },
          { code: "  // Serialize thành JSON:", note: "" },
          { code: "  String json = JsonMapper.toJson(event);", note: "→ GỌI JsonMapper.java: Gson/Jackson serialize event → JSON string" },
          { code: "", note: "" },
          { code: "  // Lấy danh sách subscriber và gửi song song:", note: "" },
          { code: "  Set<ClientSession> subscribers = clientRegistry.getSubscribers(auction.getId());", note: "→ GỌI ClientConnectionRegistry.java: Map<auctionId, Set<Session>>" },
          { code: "  subscribers.parallelStream()  // gửi song song — nhanh hơn forEach", note: "parallelStream: Java tự chia việc cho nhiều thread trong pool" },
          { code: "    .forEach(session -> {", note: "" },
          { code: "      try {", note: "" },
          { code: "        session.send(json);     // ghi vào socket của client đó", note: "→ GỌI ClientSession.send(): writer.write(json+'\\n') + flush()" },
          { code: "      } catch (IOException e) {", note: "Client ngắt kết nối bất ngờ" },
          { code: "        LoggerUtil.warn('Client disconnected: ' + session.getSessionId());", note: "→ GỌI LoggerUtil.java" },
          { code: "        clientRegistry.remove(session); // dọn dẹp", note: "→ GỌI ClientConnectionRegistry: xóa session ngắt kết nối" },
          { code: "      }", note: "" },
          { code: "    });", note: "" },
          { code: "}", note: "" },
        ],
        links: [
          { from: "BroadcastService.java", line: "new BidUpdateEvent(...)", to: "common/.../dto/bid/BidUpdateEvent.java", why: "Tạo event DTO từ module common — client cũng dùng class này" },
          { from: "BroadcastService.java", line: "JsonMapper.toJson(event)", to: "util/JsonMapper.java", why: "Serialize event object thành JSON string" },
          { from: "BroadcastService.java", line: "clientRegistry.getSubscribers(auctionId)", to: "socket/ClientConnectionRegistry.java", why: "Lấy Set<ClientSession> đang xem auction này" },
          { from: "BroadcastService.java", line: "session.send(json)", to: "socket/ClientSession.java", why: "Ghi JSON vào socket TCP của từng client (Observer)" },
        ]
      },
    ]
  },
  {
    id: "concurrency", label: "⚡ Đồng Thời", color: "#d97706",
    title: "Xử Lý Đồng Thời — 3 Người Bid Cùng Lúc",
    subtitle: "Tại sao không bị Lost Update, Race Condition hay 2 người cùng thắng?",
    steps: [
      {
        side: "server", icon: "🌊", highlight: false,
        component: "Tình huống: 3 Thread gọi BidService.placeBid() cùng lúc",
        path: "server/.../concurrency/LockRegistry.java + AuctionLockManager.java",
        fileMeaning: "LockRegistry lưu ConcurrentHashMap<auctionId, ReentrantLock> — mỗi auction một lock riêng. AuctionLockManager cung cấp executeLocked() — template method an toàn, đảm bảo lock luôn được giải phóng qua finally.",
        action: "Thread A lock.lock() ✅ → B/C blocked → A xử lý xong → unlock → B vào",
        lines: [
          { code: "// LockRegistry.java:", note: "" },
          { code: "private final ConcurrentHashMap<Long, ReentrantLock> locks", note: "ConcurrentHashMap: thread-safe HashMap — nhiều thread đọc/ghi OK" },
          { code: "  = new ConcurrentHashMap<>();", note: "Long = auctionId, ReentrantLock = lock riêng cho auction đó" },
          { code: "", note: "" },
          { code: "public ReentrantLock getLock(long auctionId) {", note: "→ ĐƯỢC GỌI bởi BidService trước mỗi bid" },
          { code: "  return locks.computeIfAbsent(", note: "computeIfAbsent: atomic — nếu chưa có key thì tạo mới, thread-safe" },
          { code: "    auctionId,", note: "" },
          { code: "    k -> new ReentrantLock()); // tạo lock mới cho auction mới", note: "Auction 5: lock5, Auction 6: lock6 — không chặn nhau" },
          { code: "}", note: "" },
          { code: "", note: "" },
          { code: "// Kịch bản 3 thread cùng lúc cho Auction 5:", note: "" },
          { code: "// currentPrice = 1.000.000, Thread A bid 1.5M, B bid 1.6M, C bid 1.55M", note: "" },
          { code: "", note: "" },
          { code: "// Thread A (chạy đầu tiên):", note: "" },
          { code: "lock.lock(); // ← A chiếm lock  ✅ — vào ngay", note: "" },
          { code: "// ... B và C cố lock.lock() nhưng BLOCKED tại đây ...", note: "JVM treo B và C — không dùng CPU khi chờ" },
          { code: "auction = auctionDao.findById(5);  // price=1.000.000, version=0", note: "" },
          { code: "1.500.000 > 1.000.000 → HỢP LỆ ✅", note: "" },
          { code: "INSERT bid(A, 1.500.000)", note: "" },
          { code: "UPDATE auctions SET price=1.500.000, version=1 WHERE id=5 AND version=0; // 1 row", note: "" },
          { code: "lock.unlock(); // ← GIẢI PHÓNG — B hoặc C được vào", note: "JVM scheduler quyết định B hay C vào trước" },
          { code: "", note: "" },
          { code: "// Thread B (vào sau A):", note: "" },
          { code: "lock.lock(); // ← B chiếm lock ✅", note: "" },
          { code: "auction = auctionDao.findById(5);  // price=1.500.000, version=1 (MỚI!)", note: "B đọc giá MỚI NHẤT — không dùng cache cũ" },
          { code: "1.600.000 > 1.500.000 → HỢP LỆ ✅", note: "" },
          { code: "UPDATE ... WHERE id=5 AND version=1; // 1 row", note: "" },
          { code: "lock.unlock(); // C được vào", note: "" },
          { code: "", note: "" },
          { code: "// Thread C (vào cuối):", note: "" },
          { code: "lock.lock(); // ← C chiếm lock ✅", note: "" },
          { code: "auction = auctionDao.findById(5);  // price=1.600.000, version=2", note: "" },
          { code: "1.550.000 <= 1.600.000 → KHÔNG HỢP LỆ ❌", note: "" },
          { code: "throw new InvalidBidException('Bid thấp hơn giá hiện tại');", note: "C bị từ chối — không có Lost Update" },
          { code: "lock.unlock(); // finally block — vẫn chạy dù exception", note: "" },
        ],
        links: [
          { from: "LockRegistry.java", line: "locks.computeIfAbsent(auctionId, k->new ReentrantLock())", to: "java.util.concurrent.ReentrantLock", why: "Tạo lock mới theo auctionId nếu chưa có — atomic operation" },
          { from: "BidService.java", line: "lock.lock() / lock.unlock()", to: "concurrency/LockRegistry.java", why: "Lấy lock và chiếm/giải phóng để tạo critical section" },
          { from: "BidService.java (finally)", line: "lock.unlock()", to: "Thread B/C đang chờ", why: "Sau unlock, JVM scheduler cho phép thread tiếp theo vào" },
        ]
      },
      {
        side: "server", icon: "🛡️", highlight: true,
        component: "Optimistic Locking — cột version trong bảng auctions",
        path: "server/src/main/java/com/auction/server/dao/sqlite/SQLiteAuctionDao.java",
        fileMeaning: "Optimistic Locking là tầng bảo vệ thứ 2 ở tầng database — phòng ngừa các tiến trình ngoài BidService (như admin tool, migration script) ghi đè dữ liệu. Không cần lock database — chỉ kiểm tra version khi ghi.",
        action: "UPDATE WHERE version=oldVersion → 0 rows affected → detect conflict → rollback",
        lines: [
          { code: "// Tại sao cần cả 2: ReentrantLock + Optimistic Lock?", note: "" },
          { code: "// ReentrantLock: bảo vệ trong JVM — tốt nhưng chỉ cho process này", note: "" },
          { code: "// Optimistic Lock: bảo vệ tầng DB — phòng ngừa mọi nguồn ghi", note: "" },
          { code: "", note: "" },
          { code: "// Cột version trong schema.sql:", note: "" },
          { code: "CREATE TABLE auctions (", note: "" },
          { code: "  ...,", note: "" },
          { code: "  version INTEGER NOT NULL DEFAULT 0  -- bắt đầu từ 0", note: "Tăng 1 sau mỗi lần UPDATE thành công" },
          { code: ");", note: "" },
          { code: "", note: "" },
          { code: "// SQLiteAuctionDao.updateAfterBid() — Optimistic Locking:", note: "" },
          { code: "String sql = 'UPDATE auctions'", note: "" },
          { code: "  + ' SET current_price = ?,'", note: "" },
          { code: "  + '     version       = version + 1'  -- tự tăng", note: "Mỗi UPDATE thành công → version tăng 1" },
          { code: "  + ' WHERE id      = ?'", note: "" },
          { code: "  + '   AND version = ?';  // ← KIỂM TRA VERSION!", note: "Nếu version trong DB ≠ version ta đọc → 0 rows affected" },
          { code: "", note: "" },
          { code: "int rowsUpdated = ps.executeUpdate();", note: "" },
          { code: "if (rowsUpdated == 0) {", note: "0 rows = version đã thay đổi = conflict" },
          { code: "  // Ai đó đã ghi trước ta (dù đã có ReentrantLock)", note: "" },
          { code: "  throw new DataAccessException('Optimistic lock conflict');", note: "TransactionManager bắt → rollback toàn bộ transaction" },
          { code: "}", note: "" },
          { code: "", note: "" },
          { code: "// Ví dụ minh họa Optimistic Lock:", note: "" },
          { code: "// DB: version=3. Ta đọc auction với version=3.", note: "" },
          { code: "// Admin tool đồng thời update auction → version thành 4.", note: "" },
          { code: "// Ta chạy UPDATE WHERE version=3 → 0 rows (DB đã là 4).", note: "" },
          { code: "// → Phát hiện conflict → rollback → không ghi đè dữ liệu admin.", note: "" },
        ],
        links: [
          { from: "SQLiteAuctionDao.java", line: "AND version = ?", to: "schema.sql (cột version)", why: "Optimistic lock check — WHERE 0 rows → conflict" },
          { from: "SQLiteAuctionDao.java", line: "throw new DataAccessException", to: "TransactionManager.java (catch)", why: "Exception → rollback toàn bộ transaction" },
          { from: "TransactionManager.java", line: "conn.rollback()", to: "Database.java connection", why: "Hoàn tác INSERT bid + UPDATE auction nếu conflict" },
        ]
      },
    ]
  },
];

// ─── SUB-COMPONENTS ───────────────────────────────────────────────────────────
function ModTag({ path }) {
  const mod = !path ? "common"
    : path.startsWith("server") ? "server"
    : path.startsWith("client") ? "client" : "common";
  const c = C[mod];
  return <span style={{ fontSize:10, background:`${c}20`, color:c, border:`1px solid ${c}44`, borderRadius:10, padding:"1px 7px", fontWeight:700, fontFamily:"monospace" }}>{mod}</span>;
}
function SideTag({ side }) {
  const m = { client:["#dbeafe","#1d4ed8","CLIENT"], server:["#dcfce7","#15803d","SERVER"], both:["#fef3c7","#92400e","CHUNG"] };
  const [bg,fg,lbl] = m[side]||m.both;
  return <span style={{ fontSize:10, background:bg, color:fg, borderRadius:20, padding:"2px 8px", fontWeight:700, fontFamily:"monospace" }}>{lbl}</span>;
}

function CodeBlock({ lines, flowColor }) {
  return (
    <div style={{ background:"#060a14", borderRadius:10, overflow:"hidden", border:`1px solid ${flowColor}22` }}>
      <div style={{ background:"#0f172a", padding:"7px 14px", borderBottom:`1px solid ${flowColor}22`, display:"flex", justifyContent:"space-between" }}>
        <span style={{ fontSize:10, color:"#6366f1", fontWeight:700, fontFamily:"monospace" }}>// CODE + CHÚ THÍCH TỪNG DÒNG</span>
        <span style={{ fontSize:10, color:C.dim }}>🔵 Code  |  🟡 Ý nghĩa</span>
      </div>
      <div style={{ padding:"10px 0", overflowX:"auto" }}>
        {lines.map((item,i)=>(
          <div key={i} style={{ display:"flex", minWidth:"max-content" }}>
            <div style={{ width:32, textAlign:"right", paddingRight:10, color:"#1e3a5f", fontSize:10, fontFamily:"monospace", lineHeight:"20px", flexShrink:0 }}>
              {item.code ? i+1 : ""}
            </div>
            <div style={{ flex:"0 0 auto", minWidth:380, maxWidth:480, paddingRight:16, lineHeight:"20px" }}>
              <pre style={{ margin:0, fontSize:12, color:C.code, fontFamily:"'Consolas','Courier New',monospace", whiteSpace:"pre" }}>{item.code}</pre>
            </div>
            {item.note && (
              <div style={{ flex:1, paddingLeft:12, borderLeft:"1px solid #1e293b", lineHeight:"20px" }}>
                <span style={{ fontSize:11, color:C.note, fontStyle:"italic", whiteSpace:"nowrap" }}>{item.note}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function LinksBlock({ links, flowColor }) {
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
      {links.map((ln,i)=>{
        const fromMod = ln.from.includes("common")||ln.from.includes(".//")||ln.to.includes("common") ? "common" : ln.from.includes("Client")||ln.from.includes("client") ? "client" : "server";
        const toMod = ln.to.includes("common") ? "common" : ln.to.includes("client")||ln.to.includes("Controller")||ln.to.includes("View")||ln.to.includes("fxml") ? "client" : "server";
        const fc = C[fromMod]||flowColor, tc = C[toMod]||C.muted;
        return (
          <div key={i} style={{ background:"#111827", borderRadius:8, padding:"10px 14px", border:"1px solid #1e293b" }}>
            <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap", marginBottom:6 }}>
              <div style={{ background:`${fc}15`, border:`1px solid ${fc}44`, borderRadius:5, padding:"3px 9px", display:"flex", alignItems:"center", gap:5 }}>
                <span style={{ width:6, height:6, borderRadius:"50%", background:fc, flexShrink:0 }} />
                <span style={{ fontSize:11, color:fc, fontFamily:"monospace", fontWeight:700 }}>{ln.from}</span>
              </div>
              <span style={{ color:C.dim, fontSize:16 }}>→</span>
              <div style={{ background:`${tc}15`, border:`1px solid ${tc}44`, borderRadius:5, padding:"3px 9px", display:"flex", alignItems:"center", gap:5 }}>
                <span style={{ width:6, height:6, borderRadius:"50%", background:tc, flexShrink:0 }} />
                <span style={{ fontSize:11, color:tc, fontFamily:"monospace", fontWeight:700 }}>{ln.to}</span>
              </div>
            </div>
            <div style={{ background:"#060a14", borderRadius:4, padding:"4px 8px", marginBottom:5, border:`1px solid ${fc}18` }}>
              <span style={{ fontSize:10, color:C.dim }}>Dòng: </span>
              <code style={{ fontSize:11, color:C.code, fontFamily:"monospace" }}>{ln.line}</code>
            </div>
            <div style={{ fontSize:12, color:C.muted }}>
              <span style={{ color:flowColor, fontWeight:700 }}>→ </span>{ln.why}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
export default function App() {
  const [activeSection, setActiveSection] = useState("flow"); // "flow" | "files"
  const [activeFlow, setActiveFlow] = useState("startup");
  const [expandedStep, setExpandedStep] = useState(null);
  const [activeTab, setActiveTab] = useState("meaning");
  const [fileSearch, setFileSearch] = useState("");
  const [fileModFilter, setFileModFilter] = useState("all");

  const flow = FLOWS.find(f=>f.id===activeFlow);

  const filteredGroups = useMemo(()=>{
    return FILE_GROUPS.map(g=>({
      ...g,
      files: g.files.filter(f=>{
        const matchSearch = !fileSearch || f.name.toLowerCase().includes(fileSearch.toLowerCase()) || f.meaning.toLowerCase().includes(fileSearch.toLowerCase());
        const matchMod = fileModFilter==="all" || g.mod===fileModFilter;
        return matchSearch && matchMod;
      })
    })).filter(g=>g.files.length>0);
  }, [fileSearch, fileModFilter]);

  return (
    <div style={{ fontFamily:"'Segoe UI',system-ui,sans-serif", minHeight:"100vh", background:C.bg, color:C.text }}>
      {/* ── HEADER ── */}
      <div style={{ background:"linear-gradient(135deg,#1e1b4b,#312e81 50%,#1e1b4b)", padding:"18px 20px 14px", borderBottom:"1px solid #3730a3" }}>
        <div style={{ maxWidth:1000, margin:"0 auto" }}>
          <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:4 }}>
            <span style={{ fontSize:22 }}>🔨</span>
            <h1 style={{ margin:0, fontSize:19, fontWeight:800, color:"#c7d2fe" }}>AuctionPro — Hệ thống luồng chạy đầy đủ</h1>
          </div>
          <p style={{ margin:0, fontSize:11, color:"#818cf8" }}>Ý nghĩa từng file · Giải thích từng dòng code · Điểm liên kết file · Ôn tập chấm điểm</p>
          <div style={{ display:"flex", gap:12, marginTop:8 }}>
            {Object.entries({common:C.common,server:C.server,client:C.client}).map(([k,c])=>(
              <div key={k} style={{ display:"flex", alignItems:"center", gap:4, fontSize:11, color:C.muted }}>
                <span style={{ width:8, height:8, borderRadius:"50%", background:c }} />
                <span style={{ color:c, fontWeight:700, fontFamily:"monospace" }}>{k}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── SECTION SWITCH ── */}
      <div style={{ background:"#0d1629", borderBottom:`1px solid ${C.border}` }}>
        <div style={{ maxWidth:1000, margin:"0 auto", display:"flex", padding:"0 20px" }}>
          {[["flow","🔄 Luồng Chạy"],["files","📂 Kho File (~80 file)"]].map(([id,lbl])=>(
            <button key={id} onClick={()=>setActiveSection(id)}
              style={{ background:"transparent", color:activeSection===id?"#c7d2fe":C.muted, border:"none", borderBottom:`3px solid ${activeSection===id?"#6366f1":"transparent"}`, padding:"12px 18px", fontSize:13, fontWeight:600, cursor:"pointer" }}>
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* ══════════ SECTION: LUỒNG CHẠY ══════════ */}
      {activeSection==="flow" && (
        <div style={{ maxWidth:1000, margin:"0 auto", padding:"16px 16px 60px" }}>
          {/* Flow tab nav */}
          <div style={{ display:"flex", gap:3, flexWrap:"wrap", marginBottom:18 }}>
            {FLOWS.map(f=>(
              <button key={f.id} onClick={()=>{setActiveFlow(f.id);setExpandedStep(null);setActiveTab("meaning");}}
                style={{ background:activeFlow===f.id?f.color:"transparent", color:activeFlow===f.id?"#fff":C.muted, border:`1px solid ${activeFlow===f.id?f.color:C.border}`, borderRadius:7, padding:"6px 14px", fontSize:12, fontWeight:600, cursor:"pointer", whiteSpace:"nowrap" }}>
                {f.label}
              </button>
            ))}
          </div>

          {/* Flow header */}
          <div style={{ background:C.card, border:`2px solid ${flow.color}33`, borderRadius:12, padding:"14px 18px", marginBottom:18 }}>
            <h2 style={{ margin:"0 0 3px", fontSize:17, fontWeight:800, color:flow.color }}>{flow.title}</h2>
            <p style={{ margin:0, fontSize:12, color:C.dim }}>{flow.subtitle}</p>
            <div style={{ marginTop:10, background:"#0f172a", borderRadius:7, padding:"8px 12px", fontSize:11, color:C.dim }}>
              👆 Click từng bước → <span style={{ color:"#86efac" }}>📋 Ý nghĩa file</span> | <span style={{ color:C.code }}>💻 Code + chú thích dòng</span> | <span style={{ color:C.link }}>🔗 Điểm kết nối</span>
            </div>
          </div>

          {/* Steps */}
          {flow.steps.map((step,i)=>{
            const isExp = expandedStep===i;
            const sc = step.highlight ? flow.color : step.side==="client" ? "#3b82f6" : step.side==="server" ? "#22c55e" : "#f59e0b";
            return (
              <div key={i}>
                {/* Card header */}
                <div onClick={()=>{setExpandedStep(isExp?null:i);setActiveTab("meaning");}}
                  style={{ background:step.highlight?`${flow.color}10`:C.card, border:`1.5px solid ${isExp?sc:step.highlight?`${flow.color}55`:C.border}`, borderRadius:isExp?"10px 10px 0 0":10, padding:"12px 16px", cursor:"pointer", position:"relative", overflow:"hidden" }}>
                  {step.highlight && <div style={{ position:"absolute",top:0,left:0,right:0,height:2,background:`linear-gradient(90deg,${flow.color},transparent)` }}/>}
                  <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                    <div style={{ width:26,height:26,borderRadius:"50%",background:step.highlight?flow.color:C.border,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:700,color:step.highlight?"#fff":C.muted,flexShrink:0 }}>{i+1}</div>
                    <span style={{ fontSize:18, flexShrink:0 }}>{step.icon}</span>
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:2, flexWrap:"wrap" }}>
                        <SideTag side={step.side} />
                        <ModTag path={step.path} />
                        <span style={{ fontSize:12, fontWeight:700, color:"#f1f5f9", fontFamily:"monospace" }}>{step.component}</span>
                      </div>
                      <div style={{ fontSize:11, color:C.muted }}>{step.action}</div>
                      <div style={{ fontSize:10, color:C.dim, fontFamily:"monospace", marginTop:1 }}>{step.path}</div>
                    </div>
                    <div style={{ color:C.dim, fontSize:13, flexShrink:0, transform:isExp?"rotate(180deg)":"none", transition:"transform 0.2s" }}>▾</div>
                  </div>
                </div>

                {/* Expanded */}
                {isExp && (
                  <div style={{ background:"#0a0f1e", border:`1.5px solid ${sc}44`, borderTop:"none", borderRadius:"0 0 10px 10px" }}>
                    {/* Sub-tabs */}
                    <div style={{ display:"flex", borderBottom:`1px solid ${C.card}` }}>
                      {[["meaning","📋 Ý nghĩa file"],["code","💻 Code + chú thích"],["links","🔗 Kết nối file"]].map(([tid,tlbl])=>(
                        <button key={tid} onClick={e=>{e.stopPropagation();setActiveTab(tid);}}
                          style={{ background:activeTab===tid?C.card:"transparent", color:activeTab===tid?"#f1f5f9":C.dim, border:"none", borderBottom:`2px solid ${activeTab===tid?flow.color:"transparent"}`, padding:"8px 15px", fontSize:12, fontWeight:600, cursor:"pointer" }}>
                          {tlbl}
                        </button>
                      ))}
                    </div>

                    <div style={{ padding:"16px 18px" }}>
                      {/* Tab: Ý nghĩa */}
                      {activeTab==="meaning" && (
                        <div>
                          <div style={{ background:C.card, borderRadius:8, padding:"12px 16px", marginBottom:12, borderLeft:`3px solid ${flow.color}` }}>
                            <div style={{ fontSize:11, color:flow.color, fontWeight:700, marginBottom:6 }}>📁 FILE NÀY LÀM GÌ?</div>
                            <p style={{ margin:0, fontSize:13, color:"#cbd5e1", lineHeight:1.75 }}>{step.fileMeaning}</p>
                          </div>
                          <div style={{ background:"#111827", borderRadius:7, padding:"8px 12px" }}>
                            <span style={{ fontSize:10, color:C.dim }}>Đường dẫn: </span>
                            <code style={{ fontSize:11, color:flow.color, fontFamily:"monospace" }}>{step.path}</code>
                          </div>
                        </div>
                      )}

                      {/* Tab: Code */}
                      {activeTab==="code" && <CodeBlock lines={step.lines} flowColor={flow.color} />}

                      {/* Tab: Kết nối */}
                      {activeTab==="links" && (
                        <div>
                          <div style={{ fontSize:12, color:C.dim, marginBottom:12 }}>Dòng code nào gọi file nào và tại sao:</div>
                          <LinksBlock links={step.links} flowColor={flow.color} />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {i<flow.steps.length-1 && <div style={{ display:"flex", justifyContent:"center", margin:"4px 0", color:C.border, fontSize:16 }}>↓</div>}
              </div>
            );
          })}
        </div>
      )}

      {/* ══════════ SECTION: KHO FILE ══════════ */}
      {activeSection==="files" && (
        <div style={{ maxWidth:1000, margin:"0 auto", padding:"16px 16px 60px" }}>
          {/* Search + filter */}
          <div style={{ display:"flex", gap:10, marginBottom:16, flexWrap:"wrap" }}>
            <input
              value={fileSearch}
              onChange={e=>setFileSearch(e.target.value)}
              placeholder="🔍 Tìm file hoặc từ khóa (ví dụ: BidService, token, lock...)"
              style={{ flex:1, minWidth:240, background:C.card, border:`1px solid ${C.border}`, borderRadius:8, padding:"9px 14px", color:C.text, fontSize:13, outline:"none" }}
            />
            <select value={fileModFilter} onChange={e=>setFileModFilter(e.target.value)}
              style={{ background:C.card, border:`1px solid ${C.border}`, borderRadius:8, padding:"9px 12px", color:C.text, fontSize:12, cursor:"pointer" }}>
              <option value="all">Tất cả module</option>
              <option value="common">common</option>
              <option value="server">server</option>
              <option value="client">client</option>
            </select>
          </div>

          <div style={{ fontSize:12, color:C.dim, marginBottom:16 }}>
            Hiển thị {filteredGroups.reduce((s,g)=>s+g.files.length,0)} file trong {filteredGroups.length} nhóm
          </div>

          {filteredGroups.map(group=>(
            <div key={group.label} style={{ marginBottom:20 }}>
              <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:10, padding:"8px 14px", background:C.card, borderRadius:8, borderLeft:`3px solid ${C[group.mod]||C.muted}` }}>
                <span style={{ fontSize:14, fontWeight:800, color:C[group.mod] }}>{group.label}</span>
                <span style={{ fontSize:11, color:C.dim }}>{group.desc}</span>
                <span style={{ marginLeft:"auto", fontSize:10, color:C[group.mod], background:`${C[group.mod]}15`, padding:"2px 8px", borderRadius:10 }}>{group.files.length} file</span>
              </div>

              <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                {group.files.map(file=>(
                  <div key={file.name} style={{ background:"#111827", borderRadius:8, padding:"12px 16px", border:`1px solid ${C.border}`, display:"flex", gap:14, alignItems:"flex-start" }}>
                    <div style={{ flexShrink:0, minWidth:180 }}>
                      <div style={{ fontSize:13, fontWeight:700, color:C[group.mod], fontFamily:"monospace", marginBottom:3 }}>{file.name}</div>
                      <div style={{ fontSize:10, color:C.dim, fontFamily:"monospace", lineHeight:1.4 }}>{file.path.split("/").slice(0,-1).join("/")}/</div>
                    </div>
                    <div style={{ flex:1 }}>
                      <p style={{ margin:0, fontSize:12, color:"#cbd5e1", lineHeight:1.7 }}>{file.meaning}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {filteredGroups.length===0 && (
            <div style={{ textAlign:"center", padding:"40px 20px", color:C.dim, fontSize:14 }}>
              Không tìm thấy file nào phù hợp với từ khóa "{fileSearch}"
            </div>
          )}
        </div>
      )}
    </div>
  );
}