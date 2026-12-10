// A finding opened from the board shows in `modal` over it. Opened by its address, it is a page of its own.
export default function FindingsLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  return (
    <>
      {children}
      {modal}
    </>
  );
}
