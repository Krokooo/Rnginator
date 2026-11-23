import {useState} from 'react'
interface AppheaderProps{
    title:string
    description: string
}

function Appheader({ title, description}: AppheaderProps) {
    const [isDescriptionVisible , setIsDescriptionVisible] = useState(true)
    return(
    <header className='app-header'>
        <h1>{title}</h1>
        <button
  className='description-toggle'
  type="button"
  onClick={() => setIsDescriptionVisible((previous) => !previous)}
>
  {isDescriptionVisible ? 'Ukryj opis' : 'Pokaż opis'}
</button>

{isDescriptionVisible && <p>{description}</p>}
    </header>
    )
}

export default Appheader
