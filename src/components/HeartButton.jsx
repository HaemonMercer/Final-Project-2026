// 愛心按鈕：按一下加入想看，再按一下取消
function HeartButton({ drama, toggleWant }) {
  return (
    <button
      type="button"
      className="heart-button"
      aria-label={'想看' + drama.title}
      aria-pressed={drama.wantToSee}
      onClick={() => toggleWant(drama.id)}
    >
      <svg className="heart" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 20.5C5 15.5 2.5 12 2.5 8.6A5 5 0 0 1 12 6.4a5 5 0 0 1 9.5 2.2c0 3.4-2.5 6.9-9.5 11.9Z" />
      </svg>
    </button>
  )
}

export default HeartButton
