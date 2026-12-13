// While /rewards is read on the server (a slow database, the first request after a start).
export default function RewardsLoading() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-5 pt-14">
      <h1 className="text-[22px] leading-[1.4] font-bold">จิ๊กซอว์คำศัพท์</h1>
      <p role="status" className="text-base leading-[1.6] text-muted">กำลังโหลด…</p>
    </main>
  );
}
