import { Slot } from '@radix-ui/react-slot'

// Adapted from the shadcn/ui Button supplied with 21st.dev's Editorial Image Hero.
export function Button({ asChild = false, className = '', ...props }) {
  const Component = asChild ? Slot : 'button'
  return <Component className={`button ${className}`} {...props} />
}

export function ExploreLink() {
  return <Button asChild><a href="#categories">Explore events</a></Button>
}
